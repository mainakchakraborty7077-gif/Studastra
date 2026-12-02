"use client";

import { useEffect, useState, type FormEvent } from "react";
import AdminShell from "@/components/AdminShell";
import { createClient } from "@/lib/supabase/client";
import { SYLLABUS_BY_CLASS } from "@/lib/syllabus";
import {
  getYouTubeEmbedUrl,
  LEARNING_CONTENT_BUCKET,
  type ContentClass,
  type ContentSubject,
  type LearningVideo,
} from "@/lib/learning-content";
import { BASICS_CHAPTER, placeVideo, syllabusChapters, withLibraryTag, type LibraryBoard, type LibraryLanguage } from "@/lib/learning-library";

const BATCH_OPTIONS: { value: ContentClass | "9" | "10"; label: string; ready: boolean }[] = [
  { value: "11", label: "Vidya Akadosh · Class 11", ready: true },
  { value: "12", label: "Vidya Aurora · Class 12", ready: true },
  { value: "9", label: "Stella Luminara · Class 9 (opens soon)", ready: false },
  { value: "10", label: "Stella Aestheria · Class 10 (opens soon)", ready: false },
];
const CUSTOM = "__custom__";

const SUBJECTS: ContentSubject[] = ["Physics", "Chemistry", "Mathematics", "Biology"];
const VIDEO_MIME_BY_EXTENSION: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  ogg: "video/ogg",
  ogv: "video/ogg",
  "3gp": "video/3gpp",
};
const VIDEO_ACCEPT = ".mp4,.webm,.mov,.avi,.mpeg,.mpg,.ogg,.ogv,.3gp,video/*";
const VIDEO_SELECT =
  "id,title,description,subject,class_level,chapter,playlist_order,youtube_url,file_path,published,created_at";

export default function AdminVideosPage() {
  const [videos, setVideos] = useState<LearningVideo[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState<ContentSubject>("Physics");
  const [classLevel, setClassLevel] = useState<ContentClass>("11");
  const [chapter, setChapter] = useState<string>(SYLLABUS_BY_CLASS["11"].Physics[0]);
  const [customChapter, setCustomChapter] = useState("");
  const [kind, setKind] = useState<"chapter" | "basic">("chapter");
  const [board, setBoard] = useState<LibraryBoard | "">("");
  const [playlistOrder, setPlaylistOrder] = useState(1);
  const [language, setLanguage] = useState<LibraryLanguage | "">("");
  const [sourceType, setSourceType] = useState<"youtube" | "file">("youtube");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Loading videos...");

  const chapters: readonly string[] = syllabusChapters(classLevel, subject).filter((c) => c !== BASICS_CHAPTER);
  const finalChapter = kind === "basic" ? BASICS_CHAPTER : chapter === CUSTOM ? customChapter.trim() || "Other" : chapter;

  async function loadVideos() {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("learning_videos")
      .select(VIDEO_SELECT)
      .order("playlist_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) throw error;
    setVideos((data ?? []) as LearningVideo[]);
    setMessage("");
  }

  useEffect(() => {
    void loadVideos().catch((error) =>
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load videos. Check the video playlist database setup.",
      ),
    );
  }, []);

  useEffect(() => {
    if (chapter !== CUSTOM && !chapters.includes(chapter)) setChapter(chapters[0]);
  }, [chapters, chapter]);

  useEffect(() => {
    const currentPlaylist = videos.filter(
      (video) =>
        video.class_level === classLevel &&
        video.subject === subject &&
        video.chapter === finalChapter,
    );
    setPlaylistOrder(
      Math.max(0, ...currentPlaylist.map((video) => video.playlist_order || 0)) + 1,
    );
  }, [videos, classLevel, subject, finalChapter]);

  async function addVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");

    let uploadedPath: string | null = null;

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in again.");

      if (sourceType === "youtube" && !getYouTubeEmbedUrl(youtubeUrl)) {
        throw new Error("Enter a valid YouTube video link.");
      }

      if (sourceType === "file") {
        const extension = file?.name
          .split(".")
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        const contentType = extension ? VIDEO_MIME_BY_EXTENSION[extension] : null;
        if (!file || !contentType) {
          throw new Error("Choose MP4, WebM, MOV, AVI, MPEG, OGG, or 3GP video.");
        }
        if (file.size > 200 * 1024 * 1024) {
          throw new Error("The video must be 200 MB or smaller.");
        }

        uploadedPath = "videos/" + crypto.randomUUID() + "." + extension;
        const { error: uploadError } = await supabase.storage
          .from(LEARNING_CONTENT_BUCKET)
          .upload(uploadedPath, file, { contentType, upsert: false });
        if (uploadError) throw uploadError;
      }

      const { data, error } = await supabase
        .from("learning_videos")
        .insert({
          title: title.trim(),
          description: withLibraryTag(description.trim(), { language: language || undefined, board: board || undefined }),
          subject,
          class_level: classLevel,
          chapter: finalChapter,
          playlist_order: playlistOrder,
          youtube_url: sourceType === "youtube" ? youtubeUrl.trim() : null,
          file_path: uploadedPath,
          published,
          created_by: user.id,
        })
        .select(VIDEO_SELECT)
        .single();

      if (error) throw error;

      setVideos((current) => [...current, data as LearningVideo]);
      setTitle("");
      setDescription("");
      setYoutubeUrl("");
      setFile(null);
      const fileInput = document.getElementById("video-file") as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
      setMessage("Video added to the chapter playlist.");
    } catch (error) {
      if (uploadedPath) {
        await createClient().storage.from(LEARNING_CONTENT_BUCKET).remove([uploadedPath]);
      }
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not add this video. Check the Supabase learning library setup.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteVideo(video: LearningVideo) {
    const supabase = createClient();
    const { error } = await supabase.from("learning_videos").delete().eq("id", video.id);
    if (error) {
      setMessage(error.message);
      return;
    }
    if (video.file_path) {
      await supabase.storage.from(LEARNING_CONTENT_BUCKET).remove([video.file_path]);
    }
    setVideos((current) => current.filter((item) => item.id !== video.id));
    setMessage("Video removed.");
  }

  async function moveVideo(video: LearningVideo, newChapter: string) {
    if (!newChapter || newChapter === video.chapter) return;
    const { error } = await createClient().from("learning_videos").update({ chapter: newChapter }).eq("id", video.id);
    if (error) { setMessage(error.message); return; }
    setVideos((current) => current.map((item) => (item.id === video.id ? { ...item, chapter: newChapter } : item)));
    setMessage(`Moved "${video.title}" to ${newChapter}.`);
  }

  async function togglePublished(video: LearningVideo) {
    const supabase = createClient();
    const { error } = await supabase
      .from("learning_videos")
      .update({ published: !video.published })
      .eq("id", video.id);
    if (error) {
      setMessage(error.message);
      return;
    }
    setVideos((current) =>
      current.map((item) =>
        item.id === video.id ? { ...item, published: !video.published } : item,
      ),
    );
  }

  return (
    <AdminShell
      title="Video editor"
      subtitle="Build subject and chapter playlists. Each video keeps its own description and position."
    >
      <form onSubmit={addVideo} className="ad-card ad-form">
        <div>
          <label htmlFor="video-title">Video title</label>
          <input id="video-title" required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div>
          <label htmlFor="video-subject">Subject</label>
          <select id="video-subject" value={subject} onChange={(event) => setSubject(event.target.value as ContentSubject)}>
            {SUBJECTS.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="video-class">Batch / class</label>
          <select
            id="video-class"
            value={classLevel}
            onChange={(event) => setClassLevel(event.target.value as ContentClass)}
          >
            {BATCH_OPTIONS.map((item) => <option key={item.value} value={item.value} disabled={!item.ready}>{item.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="video-board">Board</label>
          <select id="video-board" value={board} onChange={(event) => setBoard(event.target.value as LibraryBoard | "")}>
            <option value="">All boards</option>
            <option value="wb">WB Board only</option>
            <option value="cbse">CBSE only</option>
            <option value="icse">ICSE / ISC only</option>
          </select>
        </div>
        <div>
          <label htmlFor="video-kind">Video type</label>
          <select id="video-kind" value={kind} onChange={(event) => setKind(event.target.value as "chapter" | "basic")}>
            <option value="chapter">Chapter video</option>
            <option value="basic">Basic video (foundation, shown first)</option>
          </select>
        </div>
        {kind === "chapter" && (
          <div>
            <label htmlFor="video-chapter">Syllabus chapter</label>
            <select id="video-chapter" value={chapter} onChange={(event) => setChapter(event.target.value)}>
              {chapters.map((item) => <option key={item} value={item}>{item}</option>)}
              <option value={CUSTOM}>Other topic (type it)…</option>
            </select>
            {chapter === CUSTOM && (
              <input style={{ marginTop: 8 }} required maxLength={80} value={customChapter} onChange={(event) => setCustomChapter(event.target.value)} placeholder="Topic name, e.g. Pair of Straight Lines" />
            )}
          </div>
        )}
        <div>
          <label htmlFor="video-language">Language</label>
          <select id="video-language" value={language} onChange={(event) => setLanguage(event.target.value as LibraryLanguage | "")}>
            <option value="">Auto-detect from title</option>
            <option value="English">English version</option>
            <option value="Bangla">Bangla version</option>
          </select>
        </div>
        <div>
          <label htmlFor="video-order">Playlist number</label>
          <input id="video-order" type="number" min={1} step={1} required value={playlistOrder} onChange={(event) => setPlaylistOrder(Math.max(1, Number(event.target.value) || 1))} />
          <small>Next suggested number for this chapter playlist.</small>
        </div>
        <div>
          <label htmlFor="video-source">Video source</label>
          <select id="video-source" value={sourceType} onChange={(event) => { setSourceType(event.target.value as "youtube" | "file"); setFile(null); }}>
            <option value="youtube">YouTube link</option>
            <option value="file">Upload video file</option>
          </select>
        </div>
        {sourceType === "youtube" ? (
          <div className="full">
            <label htmlFor="youtube-url">YouTube URL</label>
            <input id="youtube-url" type="url" required value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
          </div>
        ) : (
          <div className="full">
            <label htmlFor="video-file">Video file (MP4, WebM, MOV, AVI, MPEG, OGG, or 3GP; up to 200 MB)</label>
            <input id="video-file" type="file" accept={VIDEO_ACCEPT} required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </div>
        )}
        <div className="full">
          <label htmlFor="video-description">Description for this video</label>
          <textarea id="video-description" rows={3} maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What will students learn in this video?" />
        </div>
        <label className="full">
          <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} /> Publish for students
        </label>
        <div className="full"><button className="ad-btn" disabled={busy}>{busy ? "Saving..." : "Add video to playlist"}</button></div>
        {message && <p className="ad-msg full" role="status" aria-live="polite">{message}</p>}
      </form>

      <section className="ad-card">
        <h2>Video playlists</h2>
        {videos.length === 0 ? <p className="ad-sub">No videos added yet.</p> : videos.map((video) => {
          const placement = placeVideo(video);
          return (
          <article className="ad-q" key={video.id}>
            <p><strong>{video.class_level} · {video.subject} · {video.chapter} · Video {video.playlist_order}: {video.title}</strong></p>
            {placement.cleanDescription && <p className="ad-sub">{placement.cleanDescription}</p>}
            <p className="ad-meta">{video.youtube_url ? "YouTube" : "Video file"} · {placement.language} · {video.published ? "Published" : "Draft"}</p>
            <div>
              <button type="button" className="ad-ghost" onClick={() => void togglePublished(video)}>{video.published ? "Unpublish" : "Publish"}</button>{" "}
              <button type="button" className="ad-ghost" onClick={() => void deleteVideo(video)}>Delete</button>{" "}
              <select aria-label="Move to chapter" value="" onChange={(event) => void moveVideo(video, event.target.value)} style={{ maxWidth: 230 }}>
                <option value="">Move to chapter…</option>
                {syllabusChapters(video.class_level, video.subject).map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
          </article>
          );
        })}
      </section>
    </AdminShell>
  );
}
