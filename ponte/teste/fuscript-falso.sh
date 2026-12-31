#!/bin/sh
# DaVinci de mentira: roda o davinci.lua com luajit. A cor vem do arquivo VMSLINK_COR ("ganho|clip", "vazio", "falha" ou "fechado").
exec luajit "$(dirname "$0")/resolve-cor-falso.lua" "$3"
