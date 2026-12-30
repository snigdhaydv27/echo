"use client";

import dynamic from "next/dynamic";

// The conversation store lives in this browser.
export default dynamic(() => import("../components/Workspace"), { ssr: false });
