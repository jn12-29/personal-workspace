import type { Placement } from "./sort.ts";
export function MoveActions({
  ids,
  id,
  move,
}: {
  ids: string[];
  id: string;
  move: (change: Placement) => void;
}) {
  const index = ids.indexOf(id);
  return (
    <div className="record-moves">
      {index > 0 && (
        <button
          type="button"
          className="button quiet"
          onClick={() => move({ id, target: ids[index - 1], after: false })}
        >
          上移
        </button>
      )}
      {index < ids.length - 1 && (
        <button
          type="button"
          className="button quiet"
          onClick={() => move({ id, target: ids[index + 1], after: true })}
        >
          下移
        </button>
      )}
    </div>
  );
}
