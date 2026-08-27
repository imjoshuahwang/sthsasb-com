"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PosterPrintButton() {
  return <Button className="print-hidden" onClick={() => window.print()}><Printer />Print poster</Button>;
}
