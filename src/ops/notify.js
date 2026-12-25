/**
 * Emails the owner by opening a GitHub issue assigned to them: GitHub sends the mail, so there is no mail key to renew.
 * Always the same shape: the problem in plain words, then one thing to do.
 */
import { execFileSync } from "node:child_process";
export const letter = ({ title, problem, action }) => ({ title, body: `**What happened**\n${problem}\n\n**What to do**\n${action}\n` });
export const notifier = (owner, run = (a) => execFileSync("gh", a, { encoding: "utf8" })) => async (m) => {
  const l = letter(m);
  const open = JSON.parse(run(["issue", "list", "--state", "open", "--label", "needs-you", "--json", "title"]) || "[]");
  if (open.some((i) => i.title === l.title)) return; // never the same mail twice
  try { run(["label", "create", "needs-you", "--force"]); } catch { /* it may exist already */ }
  run(["issue", "create", "--title", l.title, "--body", l.body, "--label", "needs-you", "--assignee", owner]);
};
