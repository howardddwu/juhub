import { useI18n } from '../../shared/i18n';
import { ROW_LABELS, SIZES, SIZE_IDS, cellCount, cellLabel, colsOf, type BoardSize, type SizeId, colorAt, inkOn, ringDistance, sameCell, type Cell, type Marker } from './hueLogic';

/** 色板：20×12 网格 + 行列标签；可显示标记、待确认的选中格、揭晓时的目标框 */
export function HueBoard({
  board,
  markers = [],
  selected,
  target,
  onPick,
}: {
  board: BoardSize;
  markers?: Marker[];
  selected?: Cell | null;
  target?: Cell | null;
  onPick?: (cell: Cell) => void;
}) {
  const cells: Cell[] = [];
  const COLS = colsOf(board);
  for (let r = 0; r < board.rows; r++) for (let c = 0; c < COLS; c++) cells.push({ r, c });

  return (
    <div className="hue-board-wrap">
    <div className="hue-board" style={{ gridTemplateColumns: `16px repeat(${COLS}, minmax(17px, 1fr))` }}>
      <span />
      {Array.from({ length: COLS }, (_, c) => (
        <span key={`h${c}`} className="hue-axis">
          {c + 1}
        </span>
      ))}
      {cells.map((cell) => {
        const here = markers.filter((m) => sameCell(m.cell, cell));
        const ring = target ? ringDistance(target, cell) : -1;
        const cls = [
          'hue-cell',
          selected && sameCell(selected, cell) ? 'selected' : '',
          ring === 0 ? 'ring0' : ring === 1 ? 'ring1' : ring === 2 ? 'ring2' : '',
          target && ring > 2 ? 'dim' : '',
        ].join(' ');
        return (
          <FragmentCell key={cellLabel(cell)} cell={cell} first={cell.c === 0}>
            <button
              className={cls}
              style={{ background: colorAt(cell, board), color: inkOn(cell, board) }}
              onClick={onPick ? () => onPick(cell) : undefined}
              disabled={!onPick}
              aria-label={cellLabel(cell)}
            >
              {here.length > 0 && <span className="hue-marker">{[...here[0].player][0]}{here.length > 1 ? '+' : ''}</span>}
            </button>
          </FragmentCell>
        );
      })}
    </div>
    </div>
  );
}

function FragmentCell({ cell, first, children }: { cell: Cell; first: boolean; children: React.ReactNode }) {
  return (
    <>
      {first && <span className="hue-axis hue-axis-row">{ROW_LABELS[cell.r]}</span>}
      {children}
    </>
  );
}

/** 色板大小选择：小 / 中 / 大，按钮上写格子数 */
export function SizePicker({ value, onChange }: { value: SizeId; onChange: (id: SizeId) => void }) {
  const { t } = useI18n();
  return (
    <div className="hue-seg">
      {SIZE_IDS.map((id) => (
        <button key={id} className={`btn grow hue-size-btn ${value === id ? 'primary' : ''}`} onClick={() => onChange(id)}>
          <span>{t.hueSizeName[id]}</span>
          <span className="hue-size-count">{t.hueCells(cellCount(SIZES[id]))}</span>
        </button>
      ))}
    </div>
  );
}
