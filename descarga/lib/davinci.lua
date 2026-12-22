-- Motor do VMS Log dentro do DaVinci Resolve (P = projeto, C = clips, T = timelines)
local function fail(m) print("VMSLOG_ERRO " .. m) end
local warned = {}
local function warn(m) if not warned[m] then warned[m] = true; print("AVISO " .. m) end end
local function try(f, ...) local ok, r = pcall(f, ...); if ok then return r end return nil end

local function getResolve()
  if resolve then return resolve end
  if bmd and bmd.scriptapp then local r = try(bmd.scriptapp, "Resolve"); if r then return r end end
  if Resolve then local r = try(Resolve); if r then return r end end
  if app and app.GetResolve then return try(function() return app:GetResolve() end) end
end

local function main()
  local R = getResolve()
  if not R then return fail("nao consegui falar com o DaVinci aberto") end
  local pm = R:GetProjectManager()
  local proj = pm:GetCurrentProject()
  if not P.current and (not proj or proj:GetName() ~= P.project) then
    if proj then try(function() return pm:SaveProject() end) end
    local p2 = pm:LoadProject(P.project)
    local novo = false
    if not p2 then p2 = pm:CreateProject(P.project); novo = true end
    if not p2 then return fail("nao consegui abrir nem criar o projeto " .. P.project) end
    proj = p2
    if novo then
      proj:SetSetting("timelineFrameRate", P.fps); proj:SetSetting("timelinePlaybackFrameRate", P.fps)
      proj:SetSetting("timelineResolutionWidth", P.w); proj:SetSetting("timelineResolutionHeight", P.h)
    end
  end
  if not proj then return fail("nenhum projeto aberto") end
  local mp = proj:GetMediaPool()
  local root = mp:GetRootFolder()

  local function sub(parent, name)
    for _, f in ipairs(parent:GetSubFolderList() or {}) do if f:GetName() == name then return f end end
    return mp:AddSubFolder(parent, name)
  end
  local function bin(list) local f = root; for _, n in ipairs(list) do f = sub(f, n) or f end return f end

  -- O que ja esta no Media Pool (pelo caminho do arquivo)
  local have, tlNames = {}, {}
  local function scan(f)
    for _, it in ipairs(f:GetClipList() or {}) do
      local p = it:GetClipProperty("File Path")
      if p and p ~= "" then have[p] = it end
    end
    for _, s in ipairs(f:GetSubFolderList() or {}) do scan(s) end
  end
  scan(root)
  for i = 1, (proj:GetTimelineCount() or 0) do local t = proj:GetTimelineByIndex(i); if t then tlNames[t:GetName()] = true end end

  local item, novos, audios, videos = {}, 0, {}, {}
  for _, c in ipairs(C) do
    local it = have[c.path]
    if not it then
      mp:SetCurrentFolder(bin(c.bin))
      local r = mp:ImportMedia({ c.path })
      it = r and r[1]
      if it then
        novos = novos + 1
        for k, v in pairs(c.meta or {}) do try(function() return it:SetMetadata(k, v) end) end
      else warn("o DaVinci nao importou " .. c.path) end
    end
    if it then
      item[c.id] = it
      if c.color then try(function() return it:SetClipColor(c.color) end) end
      for _, m in ipairs(c.markers or {}) do
        local old = try(function() return it:GetMarkerByCustomData(m.id) end)
        if not (old and next(old)) then try(function() return it:AddMarker(m.frame, m.color, m.name, m.note or "", 1, m.id) end) end
      end
      if c.proxy and it:GetClipProperty("Proxy") ~= c.proxy then try(function() return it:LinkProxyMedia(c.proxy) end) end
      if c.audio then audios[#audios + 1] = it else videos[#videos + 1] = it end
    end
  end

  -- endFrame: conforme a versao, o ultimo quadro entra ou nao. Descobre com o primeiro trecho e corrige.
  local endAdj, calibrated = -1, false
  local feitas, trechos = 0, 0
  for _, t in ipairs(T) do
    local list = {}
    for _, i in ipairs(t.items) do if item[i.c] then list[#list + 1] = i else warn("trecho pulado: clip nao importado") end end
    if #list > 0 then
      local name, n = t.name, 2
      while tlNames[name] do name = t.name .. " v" .. n; n = n + 1 end
      mp:SetCurrentFolder(bin({ "TIMELINES" }))
      local tl = mp:CreateEmptyTimeline(name)
      if not tl then warn("nao criei a timeline " .. name) else
        tlNames[name] = true
        proj:SetCurrentTimeline(tl)
        if tostring(tl:GetSetting("timelineFrameRate")) ~= P.fps then
          tl:SetSetting("useCustomSettings", "1")
          if not tl:SetSetting("timelineFrameRate", P.fps) then warn("a timeline ficou em " .. tostring(tl:GetSetting("timelineFrameRate")) .. " fps, os clips sao de " .. P.fps) end
        end
        while (tl:GetTrackCount("video") or 1) < t.v do if not tl:AddTrack("video") then break end end
        while (tl:GetTrackCount("audio") or 1) < t.a do if not tl:AddTrack("audio", "stereo") then break end end
        for k, nm in ipairs(t.names) do try(function() return tl:SetTrackName("video", k, nm) end) end
        local base = tl:GetStartFrame() or 0
        local function info(i)
          local x = { mediaPoolItem = item[i.c], startFrame = i.a, endFrame = i.b + endAdj }
          if i.r then x.recordFrame = base + i.r end
          if i.t then x.trackIndex = i.t end
          if i.s then x.mediaType = 2 end
          return x
        end
        if not calibrated then
          local r = mp:AppendToTimeline({ info(list[1]) })
          local ti = r and r[1]
          local want = list[1].b - list[1].a
          if ti and want > 1 and not list[1].s and try(function() return ti:GetDuration() end) == want - 1 then
            endAdj = 0
            tl:DeleteClips({ ti })
            r = mp:AppendToTimeline({ info(list[1]) })
          end
          calibrated = true
          if r and r[1] then trechos = trechos + 1 else warn("o DaVinci recusou o primeiro trecho de " .. name) end
          table.remove(list, 1)
        end
        local k = 1
        while k <= #list do
          local lote = {}
          while k <= #list and #lote < 100 do lote[#lote + 1] = info(list[k]); k = k + 1 end
          local r = mp:AppendToTimeline(lote)
          local got = type(r) == "table" and #r or 0
          trechos = trechos + got
          if got < #lote then warn(name .. ": " .. (#lote - got) .. " trecho(s) nao entraram") end
        end
        for _, m in ipairs(t.markers or {}) do
          local f, g = m.frame, 0
          while g < 20 and not try(function() return tl:AddMarker(f, m.color, m.name, m.note or "", 1) end) do f = f + 1; g = g + 1 end
        end
        feitas = feitas + 1
      end
    end
  end

  -- Som do gravador casado com a camera pelo timecode (DaVinci 19 ou mais novo)
  local som = ""
  if P.syncAudio and #audios > 0 and #videos > 0 then
    local all = {}
    for _, i in ipairs(videos) do all[#all + 1] = i end
    for _, i in ipairs(audios) do all[#all + 1] = i end
    local ok, r = pcall(function()
      return mp:AutoSyncAudio(all, { [R.AUDIO_SYNC_MODE] = R.AUDIO_SYNC_TIMECODE, [R.AUDIO_SYNC_RETAIN_EMBEDDED_AUDIO] = true, [R.AUDIO_SYNC_RETAIN_VIDEO_METADATA] = true })
    end)
    if ok and r then som = ", som casado pelo timecode" else warn("o DaVinci nao casou o som sozinho: selecione os clips, botao direito, Auto Sync Audio, Based on Timecode") end
  end
  pm:SaveProject()
  print(string.format("VMSLOG_OK Projeto %s: %d clip(s) novos, %d timeline(s), %d trecho(s)%s.", proj:GetName(), novos, feitas, trechos, som))
end
local ok, e = pcall(main)
if not ok then fail(tostring(e)) end
