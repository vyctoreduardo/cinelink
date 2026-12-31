-- Roda dentro do fuscript do DaVinci Resolve Studio (a ponte põe "local D = pasta" na primeira linha).
-- Exporta a LUT do clip sob a agulha sem parar e só avisa a ponte quando a cor ou o clip muda.
-- Conversa por arquivos: a ponte troca o conteúdo de "vivo" a cada 2 s; se isso parar, o script termina sozinho.
local function le(p) local f = io.open(p, "rb"); if not f then return nil end local s = f:read("*a"); f:close(); return s end
local function grava(p, s) local f = io.open(p, "wb"); if f then f:write(s); f:close() end end
local function tenta(f) local ok, r = pcall(f); if ok then return r end end
local function dorme(s) if not (bmd and bmd.wait and pcall(bmd.wait, s)) then os.execute("sleep " .. s) end end

local n, ultimo = 0, nil
local function avisa(tipo, arq, clip)
  local corpo = tipo .. "\n" .. (arq or "") .. "\n" .. (clip or ""):gsub("[\r\n]", " ")
  if corpo == ultimo and tipo ~= "lut" then return end
  ultimo = corpo; n = n + 1; grava(D .. "/estado.tmp", n .. "\n" .. corpo); os.rename(D .. "/estado.tmp", D .. "/estado")
end

local R = resolve or (bmd and bmd.scriptapp and tenta(function() return bmd.scriptapp("Resolve") end)) or (Resolve and tenta(Resolve))
if not R then return avisa("semresolve") end
local TIPO = R.EXPORT_LUT_33PTCUBE
if not TIPO then return avisa("antigo") end

local batida, batidaEm, lado, antes, clipAntes, mudou, sumiu = nil, os.time(), 1, nil, nil, os.time(), 0
while true do
  local b = le(D .. "/vivo")
  if b ~= batida then batida, batidaEm = b, os.time() elseif os.time() - batidaEm > 10 then return end
  local pm = tenta(function() return R:GetProjectManager() end)
  if not pm then sumiu = sumiu + 1; if sumiu > 5 then return avisa("fechou") end
  else
    sumiu = 0
    local item = tenta(function() return pm:GetCurrentProject():GetCurrentTimeline():GetCurrentVideoItem() end)
    if not item then avisa("semclip"); antes = nil
    else
      local clip, arq = tenta(function() return item:GetName() end) or "", D .. "/lut" .. lado .. ".cube"
      os.remove(arq); grava(D .. "/inicio", "")
      local ok = tenta(function() return item:ExportLUT(TIPO, arq) end)
      local lut = ok and le(arq)
      if not lut or #lut == 0 then avisa("naoexportou", nil, clip); antes = nil
      elseif lut ~= antes or clip ~= clipAntes then
        antes, clipAntes, mudou = lut, clip, os.time(); avisa("lut", "lut" .. lado .. ".cube", clip); lado = 3 - lado
      end
    end
  end
  dorme(os.time() - mudou > 10 and 0.4 or 0.1) -- parado há um tempo: alivia o DaVinci
end
