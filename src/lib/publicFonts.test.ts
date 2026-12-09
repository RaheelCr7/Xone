import { expect, it } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "@/proxy";

it("lets unauthenticated login pages load font assets without exposing employee pages", () => {
  for (const url of ["/fonts/poppins-400.ttf", "/fonts/poppins-700.ttf", "/fonts/Poppins-OFL.txt"]) {
    expect(unstable_doesMiddlewareMatch({config, nextConfig:{}, url})).toBe(false);
  }
  for (const url of ["/home", "/admin/users/64", "/resources/64", "/fonts-private"]) {
    expect(unstable_doesMiddlewareMatch({config, nextConfig:{}, url})).toBe(true);
  }
});
