/** Soft blurred colour blobs behind a page (bubblegum pink + marigold), purely decorative. */
export function Smudge() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <span className="smudge bg-pink/45 w-[520px] h-[420px] -top-24 -end-40" />
      <span className="smudge bg-accent-bright/30 w-[420px] h-[360px] top-[520px] -start-40" />
      <span className="smudge bg-pink/35 w-[480px] h-[380px] top-[1100px] -end-32" />
      <span className="smudge bg-pink/25 w-[380px] h-[320px] top-[1700px] -start-24" />
    </div>
  )
}
