import {
  pgTable,
  bigint,
  text,
  timestamp,
  integer,
  serial,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  telegramId: bigint("telegram_id", { mode: "number" }).primaryKey(),
  googleSub: text("google_sub"),
  refreshTokenEnc: text("refresh_token_enc"),
  accessToken: text("access_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  quietHoursStart: integer("quiet_hours_start"),
  quietHoursEnd: integer("quiet_hours_end"),
  tz: text("tz").notNull().default("Europe/Kyiv"),
  language: text("language").notNull().default("uk"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const watches = pgTable(
  "watches",
  {
    id: serial("id").primaryKey(),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.telegramId, { onDelete: "cascade" }),
    spreadsheetId: text("spreadsheet_id").notNull(),
    spreadsheetTitle: text("spreadsheet_title").notNull(),
    sheetId: integer("sheet_id").notNull(),
    sheetTitle: text("sheet_title").notNull(),
    rangeA1: text("range_a1"),
    driveChannelId: text("drive_channel_id"),
    driveResourceId: text("drive_resource_id"),
    driveChannelExpiresAt: timestamp("drive_channel_expires_at", { withTimezone: true }),
    lastRevisionId: text("last_revision_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byChannel: uniqueIndex("watches_channel_idx").on(t.driveChannelId),
    byUser: index("watches_user_idx").on(t.userId),
    bySpreadsheet: index("watches_spreadsheet_idx").on(t.spreadsheetId),
  }),
);

export const snapshots = pgTable("snapshots", {
  watchId: integer("watch_id")
    .primaryKey()
    .references(() => watches.id, { onDelete: "cascade" }),
  valuesJson: jsonb("values_json").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Watch = typeof watches.$inferSelect;
export type Snapshot = typeof snapshots.$inferSelect;
