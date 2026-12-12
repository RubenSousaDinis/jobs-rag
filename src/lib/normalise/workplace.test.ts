import { describe, expect, it } from "vitest";
import { normaliseWorkplace, type WorkplaceInput } from "./workplace";

describe("normaliseWorkplace", () => {
  it.each<[string, WorkplaceInput, string | null]>([
    ["workplaceType Remote", { workplaceType: "Remote", isRemote: true, locations: ["Lisbon"] }, "remote"],
    ["workplaceType Hybrid wins over isRemote true", { workplaceType: "Hybrid", isRemote: true, locations: ["London"] }, "hybrid"],
    ["workplaceType OnSite", { workplaceType: "OnSite", isRemote: false, locations: ["Paris"] }, "onsite"],
    ["workplaceType On-site spelling", { workplaceType: "On-site", locations: ["Paris"] }, "onsite"],
    ["workplaceType wins over a 'remote' location", { workplaceType: "OnSite", locations: ["Remote - US"] }, "onsite"],
    ["workplaceType null + isRemote true → remote", { workplaceType: null, isRemote: true, locations: ["Berlin"] }, "remote"],
    ["no workplaceType, 'remote' in the location", { workplaceType: null, isRemote: null, locations: ["Remote - Canada"] }, "remote"],
    ["'remote' in a secondary location", { locations: ["London", "UK (Remote)"] }, "remote"],
    ["isRemote false alone says nothing", { workplaceType: null, isRemote: false, locations: ["Madrid"] }, null],
    ["an unknown workplaceType falls through", { workplaceType: "Flexible", isRemote: true, locations: [] }, "remote"],
    ["'remote' must be a word", { locations: ["Remoteville"] }, null],
    ["nothing known", { locations: ["Vienna"] }, null],
  ])("%s", (_name, input, expected) => {
    expect(normaliseWorkplace(input)).toBe(expected);
  });
});
