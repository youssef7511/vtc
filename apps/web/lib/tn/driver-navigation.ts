export const driverSections = [
  ["home", "Accueil"],
  ["courses", "Courses"],
  ["rapport", "Recettes"],
  ["compte", "Compte"],
] as const;

export const driverCourseViews = [
  ["courses", "Demandes"],
  ["en-cours", "En cours"],
  ["historique", "Historique"],
] as const;

export type DriverTab = typeof driverSections[number][0];
export type DriverCourseView = typeof driverCourseViews[number][0];
export type DriverSection = DriverTab | DriverCourseView;

export function driverTab(section: DriverSection): DriverTab {
  return section === "en-cours" || section === "historique" ? "courses" : section;
}
