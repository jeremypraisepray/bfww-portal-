import type { MetadataRoute } from "next";

// Lets families add the portal to their home screen and open it like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Break Free Worldwide",
    short_name: "Break Free",
    description: "Check in, reserve classes and follow your progress at Break Free Worldwide.",
    start_url: "/",
    display: "standalone",
    background_color: "#2c2d2c",
    theme_color: "#2c2d2c",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
