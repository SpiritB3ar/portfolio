/**
 * SiteAtmosphere — quiet architectural canvas shared across public pages.
 *
 * Pure static CSS (zero continuous GPU animations, zero decorative blobs or
 * drifting watermarks behind scrolled copy). Uses a single restrained top-edge
 * ambient wash tinted to the brand teal so content stays the focal point.
 */
const SiteAtmosphere = () => {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-background transition-colors duration-500"
    >
      <div
        className="absolute inset-x-0 top-0 h-[42rem] opacity-[0.07] dark:opacity-[0.14]"
        style={{
          background:
            "radial-gradient(60% 70% at 50% -10%, hsl(var(--brand-green)) 0%, transparent 72%)",
        }}
      />
    </div>
  );
};

export default SiteAtmosphere;
