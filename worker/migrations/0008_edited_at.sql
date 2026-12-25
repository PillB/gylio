-- editedAt: when the person made the edit on their device (never later than the server's clock when it arrived).
-- updatedAt stays the server's receipt time, which is what retention uses. Conflicts compare edit times, not an
-- edit time against a receipt time: a device that was offline for a day otherwise lost to any edit that reached the
-- server before it, however old that edit was. NULL means an older row: use updatedAt.
ALTER TABLE records ADD COLUMN editedAt INTEGER;
