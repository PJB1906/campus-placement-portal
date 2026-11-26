/**
 * The fixed list of branches (owner decision, Phase 3). Jobs list the branches they accept and
 * students pick theirs from the same codes, so eligibility checks match exactly.
 */
export const BRANCHES = ["CSE", "IT", "ECE", "EEE", "MECH", "CIVIL", "CHEM", "MBA"] as const;

export type Branch = (typeof BRANCHES)[number];

export const BRANCH_LABEL: Record<Branch, string> = {
  CSE: "Computer Science",
  IT: "Information Technology",
  ECE: "Electronics and Communication",
  EEE: "Electrical and Electronics",
  MECH: "Mechanical",
  CIVIL: "Civil",
  CHEM: "Chemical",
  MBA: "MBA",
};
