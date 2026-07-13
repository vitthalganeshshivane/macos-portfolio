import { Draggable, gsap } from '#lib/gsap-draggable';
import {
	applyResizeToElement,
	calculateResize,
	getCursorForDirection,
	getDirectionFromPosition,
	type ResizeDirection,
	type ResizeState,
} from '#lib/resize-engine';
import { useWindowStore, type WindowState } from '#store';
import type { WindowKey } from '#types';
import { ResizeHandle } from '#components/ResizeHandle';
import { useGSAP } from '@gsap/react';
import type { ComponentType, ReactElement, JSX as ReactJSX } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

const WINDOW_MIN_SIZE: Record<string, { minWidth: number; minHeight: number }> = {
	finder: { minWidth: 400, minHeight: 300 },
	safari: { minWidth: 600, minHeight: 400 },
	terminal: { minWidth: 350, minHeight: 250 },
	contact: { minWidth: 300, minHeight: 350 },
	resume: { minWidth: 400, minHeight: 500 },
	photos: { minWidth: 400, minHeight: 300 },
	veronica: { minWidth: 350, minHeight: 400 },
	txtfile: { minWidth: 300, minHeight: 200 },
	imgfile: { minWidth: 300, minHeight: 250 },
};

const getWindowConstraints = (key: WindowKey) => {
	const defaults = { minWidth: 300, minHeight: 200 };
	const windowDefaults = WINDOW_MIN_SIZE[key] ?? defaults;
	return {
		...windowDefaults,
		maxWidth: window.innerWidth * 0.9,
		maxHeight: window.innerHeight * 0.9,
	};
};

const WindowWrapper = <Props extends ReactJSX.IntrinsicAttributes>(
	Component: ComponentType<Props>,
	windowKey: WindowKey,
): ComponentType<Props> => {
	const Wrapped = (props: Props): ReactElement | null => {
		const windows = useWindowStore((state: WindowState) => state.windows);
		const focusWindow = useWindowStore((state: WindowState) => state.focusWindow);
		const { isOpen, zIndex, position, size, isMaximized } = windows[windowKey];
		const ref = useRef<HTMLElement | null>(null);
		const positionRef = useRef(position);
		const sizeRef = useRef(size);
		const [isDesktop, setIsDesktop] = useState<boolean>(() =>
			typeof window !== 'undefined'
				? window.matchMedia('(min-width: 640px)').matches
				: true,
		);

		const resizeRef = useRef<{
			isActive: boolean;
			direction: ResizeDirection | null;
			startState: ResizeState | null;
			constraints: ReturnType<typeof getWindowConstraints> | null;
			latestPointer: { x: number; y: number };
			rafId: number | null;
		}>({
			isActive: false,
			direction: null,
			startState: null,
			constraints: null,
			latestPointer: { x: 0, y: 0 },
			rafId: null,
		});

		useEffect(() => {
			positionRef.current = position;
			sizeRef.current = size;
		}, [position, size]);

		useEffect(() => {
			const media = window.matchMedia('(min-width: 640px)');
			const sync = () => {
				setIsDesktop(media.matches);
			};

			sync();
			media.addEventListener('change', sync);
			return () => {
				media.removeEventListener('change', sync);
			};
		}, []);

		useGSAP(() => {
			const el = ref.current;
			if (!el || !isOpen || !isDesktop) return;

			gsap.fromTo(
				el,
				{ scale: 0.8, opacity: 0, y: 40 },
				{
					scale: 1,
					opacity: 1,
					y: 0,
					duration: 0.4,
					ease: 'power3.out',
				},
			);
		}, [isDesktop, isOpen]);

		useGSAP(() => {
			const el = ref.current;
			if (!el || !isOpen || !isDesktop) return;
			const headerTrigger = el.querySelector<HTMLElement>('.window-header');

			const draggableOptions = {
				trigger: headerTrigger ?? el,
				dragClickables: false,
				allowEventDefault: true,
				type: 'x,y',
				onPress: () => {
					focusWindow(windowKey);
				},
				onDragStart: () => {
					if (el) {
						el.style.willChange = 'transform';
					}
				},
				onDragEnd: () => {
					const x = Number(gsap.getProperty(el, 'x') ?? 0);
					const y = Number(gsap.getProperty(el, 'y') ?? 0);
					const nextPosition = {
						x: Math.round((positionRef.current?.x ?? 0) + x),
						y: Math.round((positionRef.current?.y ?? 0) + y),
					};

					gsap.set(el, { x: 0, y: 0 });
					useWindowStore.getState().setWindowPosition(windowKey, nextPosition);
					el.style.willChange = 'auto';
				},
				onDrag: () => {
					const draggable = Draggable.get(el) as
						| { y: number; update: () => void }
						| null;
					const y = draggable?.y ?? 0;
					const minY = 0;
					if (y < minY) {
						if (draggable) {
							draggable.y = minY;
							draggable.update();
						}
					}
				},
			} as unknown as Parameters<typeof Draggable.create>[1];

			const [instance] = Draggable.create(el, draggableOptions);

			return () => {
				instance.kill();
			};
		}, [focusWindow, isDesktop, isOpen, windowKey]);

		const scheduleResizeFrame = useCallback(() => {
			const state = resizeRef.current;
			if (!state.isActive || state.rafId !== null) return;

			state.rafId = window.requestAnimationFrame(() => {
				state.rafId = null;

				const el = ref.current;
				const startState = state.startState;
				const direction = state.direction;
				const constraints = state.constraints;

				if (!el || !startState || !direction || !constraints) return;

				const deltaX = state.latestPointer.x - startState.mouse.x;
				const deltaY = state.latestPointer.y - startState.mouse.y;
				const result = calculateResize(
					direction,
					startState,
					deltaX,
					deltaY,
					constraints,
				);

				applyResizeToElement(el, result);
			});
		}, []);

		const commitResize = useCallback((pointerId?: number) => {
			const state = resizeRef.current;
			const el = ref.current;
			const startState = state.startState;
			const direction = state.direction;
			const constraints = state.constraints;

			if (!el || !startState || !direction || !constraints) {
				return;
			}

			const deltaX = state.latestPointer.x - startState.mouse.x;
			const deltaY = state.latestPointer.y - startState.mouse.y;
			const result = calculateResize(
				direction,
				startState,
				deltaX,
				deltaY,
				constraints,
			);

			const { setWindowPosition, setWindowSize } = useWindowStore.getState();
			setWindowPosition(windowKey, result.pos);
			setWindowSize(windowKey, result.dim);

			state.isActive = false;
			state.direction = null;
			state.startState = null;
			state.constraints = null;
			state.latestPointer = { x: 0, y: 0 };

			if (state.rafId !== null) {
				cancelAnimationFrame(state.rafId);
				state.rafId = null;
			}

			el.style.cursor = 'default';
			el.style.willChange = 'auto';

			if (pointerId !== undefined && el.hasPointerCapture(pointerId)) {
				el.releasePointerCapture(pointerId);
			}
		}, [windowKey]);

		const handleResizeStart = useCallback(
			(direction: ResizeDirection) => (e: React.PointerEvent) => {
				const win = ref.current;
				if (!win) return;

				e.preventDefault();
				e.stopPropagation();

				const state = resizeRef.current;
				state.isActive = true;
				state.direction = direction;
				state.startState = {
					pos: {
						x: positionRef.current?.x ?? 0,
						y: positionRef.current?.y ?? 0,
					},
					dim: {
						width: sizeRef.current?.width ?? 400,
						height: sizeRef.current?.height ?? 300,
					},
					mouse: { x: e.clientX, y: e.clientY },
				};
				state.constraints = getWindowConstraints(windowKey);
				state.latestPointer = { x: e.clientX, y: e.clientY };

				focusWindow(windowKey);
				win.style.cursor = getCursorForDirection(direction);
				win.style.willChange = 'left, top, width, height';
				win.setPointerCapture(e.pointerId);
			},
			[focusWindow, windowKey],
		);

		const handlePointerMove = useCallback(
			(e: React.PointerEvent) => {
				const win = ref.current;
				if (!win) return;

				const state = resizeRef.current;
				if (isMaximized) return;

				if (state.isActive && state.direction && state.startState) {
					e.preventDefault();
					state.latestPointer = { x: e.clientX, y: e.clientY };
					win.style.cursor = getCursorForDirection(state.direction);
					scheduleResizeFrame();
					return;
				}

				const rect = win.getBoundingClientRect();
				const direction = getDirectionFromPosition(e.clientX, e.clientY, rect);
				win.style.cursor = direction ? getCursorForDirection(direction) : 'default';
			},
			[isMaximized, scheduleResizeFrame],
		);

		const handlePointerUp = useCallback(
			(e: React.PointerEvent) => {
				const win = ref.current;
				if (!win) return;

				const state = resizeRef.current;

				if (state.isActive) {
					commitResize(e.pointerId);
					return;
				}

				if (win.hasPointerCapture(e.pointerId)) {
					win.releasePointerCapture(e.pointerId);
				}
			},
			[commitResize],
		);

		useEffect(() => {
			return () => {
				const state = resizeRef.current;
				if (state.rafId !== null) {
					cancelAnimationFrame(state.rafId);
				}
			};
		}, []);

		if (!isDesktop) return null;

		const resizeDirections: ResizeDirection[] = [
			{ N: true, S: false, E: false, W: false },
			{ N: false, S: true, E: false, W: false },
			{ N: false, S: false, E: true, W: false },
			{ N: false, S: false, E: false, W: true },
			{ N: true, S: false, E: true, W: false },
			{ N: true, S: false, E: false, W: true },
			{ N: false, S: true, E: true, W: false },
			{ N: false, S: true, E: false, W: true },
		];

		return (
			<section
				id={windowKey}
				ref={ref}
				onPointerDown={() => {
					focusWindow(windowKey);
				}}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerUp}
				style={{
					zIndex,
					display: isOpen ? undefined : 'none',
					left: position?.x ?? undefined,
					top: position?.y ?? undefined,
					width: size?.width ?? undefined,
					height: size?.height ?? undefined,
				}}
				className={`desktop-window absolute ${isMaximized ? 'maximized' : ''}`}
			>
				{!isMaximized
					? resizeDirections.map((dir, i) => (
							<ResizeHandle
								key={i}
								direction={dir}
								onResizeStart={handleResizeStart}
							/>
						))
					: null}
				<Component {...props} />
			</section>
		);
	};

	const componentName = Component.displayName ?? Component.name;
	Wrapped.displayName = `windowWrapper(${componentName})`;

	return Wrapped;
};

export default WindowWrapper;
