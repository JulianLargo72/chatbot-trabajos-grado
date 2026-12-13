import { describe, expect, it } from "vitest";
import { esEnlaceConfiable } from "@/lib/enlaces";

describe("esEnlaceConfiable", () => {
  it.each(["https://poli.edu.co/x", "https://www.poli.edu.co/a?b=1"])("acepta %s", (url) => {
    expect(esEnlaceConfiable(url)).toBe(true);
  });

  it.each([
    undefined,
    "",
    "no es una url",
    "/ruta/relativa",
    "http://poli.edu.co",
    "https://poli.edu.co.otro.com",
    "https://evilpoli.edu.co",
    "https://usuario@otro.com@poli.edu.co.otro.com",
    "javascript:alert(1)",
  ])("rechaza %s", (url) => {
    expect(esEnlaceConfiable(url)).toBe(false);
  });
});
