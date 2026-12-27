// Placeholder block shown while a value loads.
export function Skeleton({ h = 18, w = "100%" }) {
  return <span className="cv-skel" style={{ height: h, width: w }} aria-hidden="true" />;
}
