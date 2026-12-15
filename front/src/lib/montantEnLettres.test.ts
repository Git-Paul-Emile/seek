import { describe, expect, it } from "vitest";
import { montantEnLettres } from "./montantEnLettres";

describe("montantEnLettres", () => {
  it.each([
    [0, "zéro"],
    [21, "vingt et un"],
    [71, "soixante et onze"],
    [80, "quatre-vingts"],
    [81, "quatre-vingt-un"],
    [97, "quatre-vingt-dix-sept"],
    [200, "deux cents"],
    [250, "deux cent cinquante"],
    [1000, "mille"],
    [80_000, "quatre-vingt mille"],
    [200_000, "deux cent mille"],
    [250_000, "deux cent cinquante mille"],
    [1_000_000, "un million"],
    [2_380_500, "deux millions trois cent quatre-vingt mille cinq cents"],
    [1_000_000_001, "un milliard un"],
  ])("écrit %i en toutes lettres", (montant, attendu) => {
    expect(montantEnLettres(montant)).toBe(attendu);
  });
});
