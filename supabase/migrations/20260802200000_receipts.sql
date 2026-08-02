-- Somewhere to hang a photo of the receipt.
--
-- The image itself lives in the private `receipts` storage bucket under
-- {user_id}/{transaction_id}.jpg, so the path carries the permission: the
-- storage policy checks that the first folder is the caller's own id. Only the
-- path is stored here.
--
-- The bucket and its policies were created alongside this migration; they live
-- in storage.* rather than public.* so `db push` does not manage them.

alter table public.transactions
  add column if not exists receipt_path text;
