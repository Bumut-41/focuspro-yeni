import { ShapeView } from "../shapeUtils.jsx";

/** Hedef ile aynı boyut (karar: 16.12.2026). TestFlowPage hedef boyutu ile aynı tutulmalı. */
export const DECOY_SIZE = 140;

/**
 * Hedefin üstünde / altında hedef-benzeri simgeler.
 * Konum CSS'te sabit: üst simgenin alt kenarı %30, alt simgenin üst kenarı %70 —
 * hedefin yasak bölgesine (%32–%68) hiçbir ekran boyunda girmez. Tıklanamaz.
 */
export function DecoyLayer({ decoys }) {
  if (!decoys?.length) return null;
  return decoys.map((d) => (
    <span key={d.id} className={`decoy-slot decoy-slot--${d.zone}`} aria-hidden="true">
      <ShapeView shape={d.shape} color={d.color} size={DECOY_SIZE} />
    </span>
  ));
}
