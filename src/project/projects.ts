/**
 * The projects list: a directory listing, and nothing written down.
 *
 * ADR-0015 is explicit that the id says *which*, never *where*, so finding
 * projects needs no id and no store: every folder in the default location
 * carrying a readable `project.md` is a project. **A derived list cannot go
 * stale and cannot be corrupted** (ADR-0016) — which is why there is no index
 * here to keep in step with the disk.
 *
 * Relocated projects, and the registry that would point at them, are out of
 * scope for slice 1.
 */
import { basename, join, samePath, type Filesystem } from "./filesystem.ts";
import { MARKER_FILE, type Project } from "./bundle.ts";
import { lineOfOpenDraft, TRUNK } from "./drafts.ts";
import { parseMarker, type ProjectMarker } from "./marker.ts";
import { isNoteFile, NOTES_FOLDER } from "../notes/notes-folder.ts";
import { PLAN_FILE } from "../plan/plan-session.ts";

// Lenient, and the only lenient decode in the application: nothing downstream
// ever writes this text back. A marker full of replacement characters simply
// fails to parse, and failing to parse is an answer this module has a name
// for. The manuscript, which *is* written back, goes through `decodeFile`'s
// strict path instead.
const decoder = new TextDecoder("utf-8", { fatal: false });

export interface ProjectsListing {
  /**
   * Every folder that is a project, **most recently edited first**: by when
   * the newest of its writing — its open drafts (`manuscript.fountain`, or a
   * branch's `manuscript 2a.fountain`), its notes and its plan — was last
   * written, newest at the top. Projects
   * edited at the same moment go by name without case, and a project whose
   * time cannot be read is still listed, after the dated ones, by name.
   */
  readonly projects: readonly Project[];
  /**
   * Folders that hold a `project.md` which could not be read.
   *
   * **Absent and unparseable are different** (ADR-0016), and this is the
   * difference. A folder with no marker is not a project and is not mentioned
   * — most folders in `Documents` are not projects, and listing them as
   * problems would be noise. A folder that *has* a marker Write-ist cannot
   * read is a project-shaped thing that went wrong, and ADR-0008 rule 4 is
   * that such a record fails **loudly** and is retained: it is named here so
   * the writer is told, and it is never adopted and never written into
   * (ADR-0015).
   */
  readonly unreadable: readonly string[];
}

/**
 * Every project in the default location, and every folder that looked like one
 * and could not be read.
 */
export async function listProjects(
  filesystem: Filesystem,
  projectsDirectory: string,
): Promise<ProjectsListing> {
  const entries = await filesystem.readDirectory(projectsDirectory);
  const projects: { readonly project: Project; readonly edited: number | undefined }[] = [];
  const unreadable: string[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory) continue;
    // A hidden folder is never a project. Write-ist does not make them, and
    // the default location is inside `Documents`, where other tools do — the
    // writer's own `.catalog-snapshot` sits there today. Reading one to find
    // out costs a line in the report the moment anything about it is
    // unusual, and it could never have been a project anyway.
    if (entry.name.startsWith(".")) continue;
    const path = join(projectsDirectory, entry.name);

    const marker = await readMarker(filesystem, path);
    if (marker === "no marker") continue;
    if (marker === "unreadable") {
      unreadable.push(entry.name);
      continue;
    }
    // The manuscript is what the writer writes, so its time is when the
    // project was last edited; a rename touches only the marker. Which files
    // those are, is `drafts.ts`'s to say: every open draft, the trunk's and
    // each branch's, so an edit on a branch counts as an edit (Noah, on #168).
    // Locked drafts are never written, and `drafts.md` is not the writing.
    // Writing in Notes or Plan is an edit too (2026-12-02): before, a project
    // whose writer had spent the day in its notes sank down Home's list.
    projects.push({ project: { path, marker }, edited: await lastEdited(filesystem, path) });
  }

  projects.sort((one, other) => {
    if (one.edited !== other.edited) {
      if (one.edited === undefined) return 1;
      if (other.edited === undefined) return -1;
      return other.edited - one.edited;
    }
    return one.project.marker.name.localeCompare(other.project.marker.name, "en", { sensitivity: "base" });
  });
  return { projects: projects.map((listed) => listed.project), unreadable: unreadable.sort() };
}

/**
 * When the newest of a project's writing was written — its open drafts, its
 * notes and its plan — or `undefined` when none has a time to read. Reading
 * the times writes nothing.
 */
async function lastEdited(filesystem: Filesystem, path: string): Promise<number | undefined> {
  let files: string[];
  try {
    files = (await filesystem.readDirectory(path))
      .filter((entry) => !entry.isDirectory && (lineOfOpenDraft(entry.name) !== undefined || entry.name === PLAN_FILE))
      .map((entry) => entry.name);
  } catch {
    files = [TRUNK.file, PLAN_FILE];
  }
  try {
    const notes = join(path, NOTES_FOLDER);
    if (await filesystem.exists(notes)) {
      for (const entry of await filesystem.readDirectory(notes)) {
        if (!entry.isDirectory && isNoteFile(entry.name)) files.push(`${NOTES_FOLDER}/${entry.name}`);
      }
    }
  } catch {
    // A notes folder that will not list: the project is dated by the rest of its writing.
  }
  let newest: number | undefined;
  for (const file of files) {
    const edited = (await filesystem.modifiedAt(join(path, file)))?.getTime();
    if (edited !== undefined && (newest === undefined || edited > newest)) newest = edited;
  }
  return newest;
}

/**
 * What a folder's marker turns out to be.
 *
 * Whether the marker is *there* is answered by listing the folder rather than
 * by whether reading it threw, because those are two different questions and
 * a thrown read cannot tell them apart. A permission error on a marker that
 * exists is `"unreadable"`, which is what makes it loud.
 */
export async function readMarker(
  filesystem: Filesystem,
  bundlePath: string,
): Promise<ProjectMarker | "no marker" | "unreadable"> {
  let held;
  try {
    held = await filesystem.readDirectory(bundlePath);
  } catch {
    // The folder itself would not open. Nothing can be said about what is in
    // it, so it is not claimed as a project.
    return "unreadable";
  }
  if (!held.some((entry) => entry.name === MARKER_FILE && !entry.isDirectory)) {
    return "no marker";
  }

  try {
    const bytes = await filesystem.readFile(join(bundlePath, MARKER_FILE));
    return parseMarker(decoder.decode(bytes)) ?? "unreadable";
  } catch {
    return "unreadable";
  }
}

/**
 * Check that the project the writer pointed at is the one on disk now: a
 * folder directly in the default location, and holding the same project id.
 *
 * The list was read a moment — or an afternoon — ago, and the folder may have
 * been moved, renamed or replaced since. Acting on a different project than
 * the one the writer chose is the one mistake these gestures cannot make.
 */
export async function confirmProject(
  filesystem: Filesystem,
  projectsDirectory: string,
  project: Project,
  Refusal: new (message: string) => Error,
): Promise<void> {
  const name = basename(project.path);
  if (!samePath(project.path, join(projectsDirectory, name))) {
    throw new Refusal(`“${project.marker.name}” is not in your projects folder, so it has been left alone.`);
  }
  const marker = await readMarker(filesystem, project.path);
  if (typeof marker === "string" || marker.projectId !== project.marker.projectId) {
    throw new Refusal(
      `“${project.marker.name}” has changed on disk since the list was read, so it has been left alone.`,
    );
  }
}
