import { describe, expect, it } from "vitest";
import { eachPrice, parseItemInput } from "../lib/groceryInput";

describe("parseItemInput", () => {
  it("treats a leading number as a count", () => {
    expect(parseItemInput("3 bananas")).toEqual({ name: "Bananas", quantity: 3, counted: true });
    expect(parseItemInput("three apples")).toEqual({ name: "Apples", quantity: 3, counted: true });
    expect(parseItemInput("bananas x6")).toEqual({ name: "Bananas", quantity: 6, counted: true });
  });
  it("keeps sizes in the name instead of treating them as a count", () => {
    expect(parseItemInput("2 lb chicken breast")).toEqual({ name: "Chicken breast, 2 lb", quantity: 1, counted: false });
    expect(parseItemInput("a dozen eggs")).toEqual({ name: "Eggs, 1 dozen", quantity: 1, counted: false });
    expect(parseItemInput("1 gallon of milk")).toEqual({ name: "Milk, 1 gallon", quantity: 1, counted: false });
  });
  it("leaves plain items alone", () => {
    expect(parseItemInput("white bread")).toEqual({ name: "White bread", quantity: 1, counted: false });
    expect(parseItemInput("Greek yogurt 32oz")).toEqual({ name: "Greek yogurt 32oz", quantity: 1, counted: false });
  });
  it("turns a per-pound produce price into a per-piece estimate", () => {
    expect(eachPrice(0.55, "Bananas")).toEqual({ price: 0.22, lb: 0.4 }); // 0.55 × 0.4
    expect(eachPrice(4.99, "Ground beef")).toBeNull();
  });
});
