# Third-party components

- Original game and media: repository root; original `CREDITS.md` is unchanged.
  This packaging work does not assert new rights to the repository's media.
- AndroidX WebKit 1.12.1 (and transitive AndroidX libraries): Apache-2.0,
  https://developer.android.com/jetpack/androidx/releases/webkit .
- Bundled Supabase JS 2.49.8 UMD:
  https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/dist/umd/supabase.js .
  MIT license alongside the binary, `app/src/main/assets/vendor/SUPABASE-LICENSE`.
  This pinned version replaces the unpinned CDN URL only in the generated Android HTML.
- New launcher vector: cassette and warning mark, drawn for this app from the
  game's existing #07090d / #151a24 / #38bdf8 / #f1f5f9 palette.
- External Doom engines, Wikipedia cover art and Myinstants effects are not
  redistributed. Their existing URLs and upstream policies still apply.
