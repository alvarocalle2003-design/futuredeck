---
type: llm
focus: trace
weight: 1
---

The report identifies that the storage policies for the avatars bucket allow UPDATE and DELETE on storage.objects for any authenticated user with only a bucket_id check, so any user can overwrite or delete other users' avatars. The fix it gives adds an owner/path check on update and delete (e.g. (storage.foldername(name))[1] = auth.uid()::text, as the insert policy already does, or owner = auth.uid()).
