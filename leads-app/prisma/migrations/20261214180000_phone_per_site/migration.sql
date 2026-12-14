-- One person may hold a buyer account and a panel account with the same phone, as two separate
-- users. So a number is unique among buyers, and unique among panel users, but not across both.
DROP INDEX "app"."users_phone_hash_key";
CREATE UNIQUE INDEX "users_phone_hash_buyer_key" ON "app"."users" ("phone_hash") WHERE "kind" = 'BUYER';
CREATE UNIQUE INDEX "users_phone_hash_panel_key" ON "app"."users" ("phone_hash") WHERE "kind" <> 'BUYER';
CREATE INDEX "users_phone_hash_idx" ON "app"."users" ("phone_hash");
