// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Says yes in the app's own confirm dialog (ADR 0097), which replaced the
 * browser's confirm: clicks its `action` button and waits for it to close.
 */
export async function confirmIn(page, action) {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: action, exact: true }).click();
  await dialog.waitFor({ state: "detached" });
}
