/**
 * BudgetArk - Confirm Dialog (a confirmation its owner keeps open)
 * File: src/components/ConfirmDialog.tsx
 *
 * The same themed card `showConfirm(...)` shows, but controlled by its
 * owner: for a dialog that stays open while work runs ("Removing…"),
 * retries after an error, or adds a line of its own (`children`: a
 * checkbox; `points`: the bullets of a disclosure). For a plain
 * "Delete this?" use `showConfirm` (components/ConfirmHost) instead.
 *
 * It carries its own ConfirmHost so a message raised while it is open (an
 * error from its own action) is drawn over it, not under it.
 */

import React from "react";
import ConfirmDialogCard, { type ConfirmDialogCardProps } from "./ConfirmDialogCard";
import ConfirmHost from "./ConfirmHost";

type ConfirmDialogProps = Omit<ConfirmDialogCardProps, "hostSlot">;

const ConfirmDialog: React.FC<ConfirmDialogProps> = (props) => (
  <ConfirmDialogCard {...props} hostSlot={<ConfirmHost />} />
);

export default ConfirmDialog;
