import "server-only";

import { createMediaStore, type MediaStore } from "@livepeer/api-client";

import { storeOver } from "../data/database";
import { postgresUploadRecords } from "./postgres";
import { storage } from "./storage";

const records = storeOver(postgresUploadRecords);

/** The instance's own files: tickets and records in its database, the files in its storage. */
export function media(): MediaStore {
  return createMediaStore({ records: records(), storage: storage() });
}

/**
 * The same, for handing to an API client: the database and storage are looked up when a file is asked
 * about, not when the client is built, since most requests never touch a file.
 */
export const instanceMedia: MediaStore = {
  requestUpload: (account, request) => media().requestUpload(account, request),
  completeUpload: (account, id) => media().completeUpload(account, id),
  list: (account) => media().list(account),
  find: (id) => media().find(id),
  keepMade: (account, made) => media().keepMade(account, made),
  clipOf: (id) => media().clipOf(id),
  urlFor: (id, forSeconds) => media().urlFor(id, forSeconds),
  remove: (account, id) => media().remove(account, id),
  share: (account, id, shared) => media().share(account, id, shared),
  forget: (userId, workspaces) => media().forget(userId, workspaces),
  stored: () => media().stored(),
  sweep: () => media().sweep(),
};
