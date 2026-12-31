import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The game is served at koehlgames.vercel.app/2050. Every fetch() in the pages carries the same prefix.
  basePath: "/2050",
};

export default nextConfig;
