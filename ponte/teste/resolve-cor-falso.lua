local function cor() local f = io.open(os.getenv("VMSLINK_COR")); local s = f and f:read("*a") or "vazio"; if f then f:close() end; return s end
local item = {
  GetName = function() return (cor():match("|(.*)")) end,
  ExportLUT = function(_, tipo, p)
    local g = tonumber(cor():match("^([%d.]+)|")); if tipo ~= 77 or not g then return false end
    local t = { "LUT_3D_SIZE 33" }; for b = 0, 32 do for v = 0, 32 do for r = 0, 32 do t[#t + 1] = string.format("%.6f %.6f %.6f", r / 32 * g, v / 32, b / 32) end end end
    local f = io.open(p, "w"); f:write(table.concat(t, "\n"), "\n"); f:close(); return true
  end,
}
resolve = { EXPORT_LUT_33PTCUBE = 77, GetProjectManager = function() if cor() == "fechado" then return nil end
  return { GetCurrentProject = function() return { GetCurrentTimeline = function() return { GetCurrentVideoItem = function() if cor() ~= "vazio" then return item end end } end } end } end }
dofile(arg[1])
