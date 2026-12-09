// EMAY brand marks, cut from the supplied artwork (see public/brand/).
const base = process.env.PUBLIC_URL || "";

export const BRAND = {
  logoLight: `${base}/brand/logo-gold-on-light.png`, // full lockup for paper / light backgrounds
  logoDark: `${base}/brand/logo-gold-on-dark.png`,   // full lockup for void / dark backgrounds
  emblem: `${base}/brand/emblem-gold.png`,           // crown + diamond only
  tiara: `${base}/brand/tiara-gold.png`,             // crown + diamond with scrollwork
  packagingBlack: `${base}/brand/packaging-black.jpg`,
  packagingWhite: `${base}/brand/packaging-white.jpg`,
  earringsBox: `${base}/brand/earrings-box.jpg`,
};

// tone: "light" for light backgrounds, "dark" for dark ones. Size it with a height class.
export const BrandLogo = ({ tone = "light", className = "", alt = "EMAY Jewels" }) => (
  <img
    src={tone === "dark" ? BRAND.logoDark : BRAND.logoLight}
    alt={alt}
    className={`w-auto select-none ${className}`}
    draggable={false}
    decoding="async"
  />
);
