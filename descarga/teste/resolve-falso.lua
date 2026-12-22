-- DaVinci de mentira para o teste: guarda o que o script do VMS Log pede e imprime no fim.
local EXC = os.getenv("FIM_EXCLUSIVO") == "1"
local function folder(n) return { n = n, subs = {}, clips = {}, GetName = function(s) return s.n end, GetSubFolderList = function(s) return s.subs end, GetClipList = function(s) return s.clips end } end
local root, cur, tls, curTl, log = folder("Master"), nil, {}, nil, {}
cur = root
local function clip(p) return { p = p, marks = {}, GetClipProperty = function(s, k) return k == "File Path" and s.p or "" end, SetMetadata = function(s, k, v) log[#log + 1] = "META " .. k .. "=" .. v; return true end, SetClipColor = function(s, c) log[#log + 1] = "COR " .. c end,
  GetMarkerByCustomData = function(s, id) return s.marks[id] or {} end, AddMarker = function(s, f, c, n, o, d, id) s.marks[id] = { f }; log[#log + 1] = "MARCA " .. f .. " " .. c .. " " .. n; return true end, LinkProxyMedia = function(s, x) log[#log + 1] = "PROXY " .. x; return true end } end
local mp = { GetRootFolder = function() return root end, AddSubFolder = function(_, f, n) local x = folder(n); table.insert(f.subs, x); return x end, SetCurrentFolder = function(_, f) cur = f end,
  ImportMedia = function(_, l) local f = io.open(l[1]); if not f then return {} end f:close(); local c = clip(l[1]); table.insert(cur.clips, c); log[#log + 1] = "IMPORTA " .. cur.n .. " " .. l[1]:match("[^/]+$"); return { c } end,
  CreateEmptyTimeline = function(_, n) local t = { n = n, items = {}, v = 1, a = 1, fps = "24", mk = {}, GetName = function(s) return s.n end, GetSetting = function(s) return s.fps end, SetSetting = function(s, k, v) if k == "timelineFrameRate" then s.fps = v end return true end, GetTrackCount = function(s, k) return k == "video" and s.v or s.a end, AddTrack = function(s, k) if k == "video" then s.v = s.v + 1 else s.a = s.a + 1 end return true end, SetTrackName = function() return true end, GetStartFrame = function() return 108000 end, DeleteClips = function(s) s.items = {}; return true end,
    AddMarker = function(s, f, c, n) if s.mk[f] then return false end s.mk[f] = true; log[#log + 1] = "TLMARCA " .. s.n .. " " .. f .. " " .. c; return true end }; tls[#tls + 1] = t; return t end,
  AppendToTimeline = function(_, l) local r = {}; for _, i in ipairs(l) do local d = i.endFrame - i.startFrame + (EXC and 0 or 1); local x = { i = i, d = d, GetDuration = function(s) return s.d end }; table.insert(curTl.items, x); r[#r + 1] = x end return r end,
  AutoSyncAudio = function(_, l, o) log[#log + 1] = "SOM " .. #l; return true end }
local proj = { n = "Untitled", GetName = function(s) return s.n end, SetSetting = function(_, k, v) log[#log + 1] = "PROJ " .. k .. "=" .. v; return true end, GetMediaPool = function() return mp end, GetTimelineCount = function() return #tls end, GetTimelineByIndex = function(_, i) return tls[i] end, SetCurrentTimeline = function(_, t) curTl = t; return true end }
local pm = { GetCurrentProject = function() return proj end, SaveProject = function() return true end, LoadProject = function() return nil end, CreateProject = function(_, n) proj.n = n; return proj end }
resolve = { AUDIO_SYNC_MODE = 1, AUDIO_SYNC_TIMECODE = 2, AUDIO_SYNC_RETAIN_EMBEDDED_AUDIO = 3, AUDIO_SYNC_RETAIN_VIDEO_METADATA = 4, GetProjectManager = function() return pm end }
dofile(arg[#arg])
local out = io.open(os.getenv("SAIDA_FALSA") or "/dev/null", "w")
for _, l in ipairs(log) do out:write(l, "\n") end
for _, t in ipairs(tls) do out:write("TL ", t.n, " fps=", t.fps, "\n"); for _, x in ipairs(t.items) do out:write("  ", x.i.mediaPoolItem.p:match("[^/]+$"), " ", x.i.startFrame, " ", x.d, " ", tostring(x.i.recordFrame or "-"), " t", tostring(x.i.trackIndex or "-"), " m", tostring(x.i.mediaType or "-"), "\n") end end
