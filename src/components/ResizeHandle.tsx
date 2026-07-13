import type { ReactElement } from 'react';
import type { ResizeDirection } from '#lib/resize-engine';

interface ResizeHandleProps {
  direction: ResizeDirection;
  onResizeStart: (direction: ResizeDirection) => (e: React.PointerEvent) => void;
}

export function ResizeHandle({ direction, onResizeStart }: ResizeHandleProps): ReactElement {
  const isN = direction.N && !direction.E && !direction.W;
  const isS = direction.S && !direction.E && !direction.W;
  const isE = direction.E && !direction.N && !direction.S;
  const isW = direction.W && !direction.N && !direction.S;
  const isCorner = (direction.N || direction.S) && (direction.E || direction.W);

  const classes = [
    'absolute z-50 pointer-events-auto',
    isN && 'top-0 left-1 right-1 h-2 cursor-ns-resize',
    isS && 'bottom-0 left-1 right-1 h-2 cursor-ns-resize',
    isE && 'right-0 top-1 bottom-1 w-2 cursor-ew-resize',
    isW && 'left-0 top-1 bottom-1 w-2 cursor-ew-resize',
    isCorner && 'h-4 w-4',
    isCorner && direction.N && direction.W && 'top-0 left-0 cursor-nwse-resize',
    isCorner && direction.N && direction.E && 'top-0 right-0 cursor-nesw-resize',
    isCorner && direction.S && direction.W && 'bottom-0 left-0 cursor-nesw-resize',
    isCorner && direction.S && direction.E && 'bottom-0 right-0 cursor-nwse-resize',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      onPointerDown={onResizeStart(direction)}
      style={{ touchAction: 'none', userSelect: 'none' }}
    />
  );
}

export default ResizeHandle;
