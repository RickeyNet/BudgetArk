/**
 * Desktop sidebar order: overview first, Profile pinned to the bottom,
 * and no tab ever dropped.
 */
import { sidebarSections } from "../sidebarOrder";

describe("sidebarSections", () => {
  it("orders the phone's tabs for a sidebar", () => {
    expect(
      sidebarSections(["DebtTracker", "Budget", "Bridge", "Utilities", "Profile"])
    ).toEqual({
      main: ["Bridge", "Budget", "DebtTracker", "Utilities"],
      bottom: ["Profile"],
    });
  });

  it("keeps a tab it does not know about, after the known ones", () => {
    const { main, bottom } = sidebarSections(["Bridge", "Reports", "Profile"]);
    expect(main).toEqual(["Bridge", "Reports"]);
    expect(bottom).toEqual(["Profile"]);
  });

  it("never invents a tab the navigator does not have", () => {
    expect(sidebarSections(["Budget"])).toEqual({ main: ["Budget"], bottom: [] });
  });

  it("shows every route exactly once", () => {
    const routes = ["Profile", "Utilities", "Extra", "Bridge", "DebtTracker", "Budget"];
    const { main, bottom } = sidebarSections(routes);
    expect([...main, ...bottom].sort()).toEqual([...routes].sort());
  });
});
