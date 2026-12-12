import { devices, type Project } from "@playwright/test";

export const dispositivos: Project[] = [
  { name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  { name: "ipad-mini", use: { ...devices["iPad Mini"] } },
  { name: "iphone-se", use: { ...devices["iPhone SE"] } },
  { name: "iphone-15", use: { ...devices["iPhone 15"] } },
  { name: "pixel-7", use: { ...devices["Pixel 7"] } },
  { name: "galaxy-s8", use: { ...devices["Galaxy S8"] } },
  { name: "celular-horizontal", use: { ...devices["Pixel 7"], viewport: { width: 844, height: 390 } } },
];
