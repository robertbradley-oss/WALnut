// The names are the pause points exposed by walnut-cli's disposable worker.
export const boundaries = [
  {
    boundary: "before_frame",
    name: "Before the log write",
    detail:
      "The worker has prepared a split. No transaction bytes have reached the log.",
  },
  {
    boundary: "after_wal_header",
    name: "After the transaction header",
    detail:
      "Only the transaction header has been written. Recovery should drop the incomplete tail.",
  },
  {
    boundary: "after_wal_page:0",
    name: "After the metadata image",
    detail:
      "The log contains the new metadata but still lacks the commit marker.",
  },
  {
    boundary: "after_frame",
    name: "Before commit",
    detail:
      "The worker wrote the page images without the commit marker. Recovery should keep the original tree.",
    quick: true,
  },
  {
    boundary: "after_commit_marker",
    name: "After the commit marker",
    detail:
      "The marker is present, but the log has yet to sync. A complete batch may survive this process stop.",
  },
  {
    boundary: "after_wal_sync",
    name: "After log sync",
    detail: "The log has synced. The worker has yet to acknowledge the commit.",
  },
  {
    boundary: "after_commit_return",
    name: "After commit",
    detail:
      "The worker acknowledged both puts before checkpoint. Recovery should restore the entire split from the log.",
    quick: true,
  },
  {
    boundary: "before_checkpoint_write",
    name: "Before checkpoint writes",
    detail:
      "The log holds the acknowledged split. The main file still contains the previous generation.",
  },
  {
    boundary: "after_checkpoint_page:first",
    name: "During checkpoint",
    detail:
      "The first changed page reached the main file. Recovery must reconcile the partial checkpoint with the log.",
    quick: true,
  },
  {
    boundary: "after_checkpoint_write",
    name: "After checkpoint writes",
    detail:
      "All changed pages and metadata are written. The main file still needs to sync.",
  },
  {
    boundary: "after_checkpoint_sync",
    name: "After checkpoint sync",
    detail:
      "The main file has synced, and the log still contains the transaction.",
  },
  {
    boundary: "after_wal_truncate",
    name: "During log reset",
    detail:
      "The worker truncated the log after verifying the main file. The shorter log has yet to sync.",
    quick: true,
  },
  {
    boundary: "after_reset_sync",
    name: "After log reset",
    detail:
      "The log reset has synced. The main file should carry the entire split.",
  },
];
