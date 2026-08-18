import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The floating dev-mode badge overlaps the simulator's left rail and shows up
  // in generated screenshots. It adds nothing here, so it is off.
  devIndicators: false,
};

export default nextConfig;
