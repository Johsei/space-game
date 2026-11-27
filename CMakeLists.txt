cmake_minimum_required(VERSION 3.20)
project(spacegame_core VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(SIM_BUILD_TESTS "Build sim-core tests" ON)
option(SIM_BUILD_APPS "Build command-line tools" ON)

# Warnings and floating-point determinism settings shared by all targets.
add_library(sim_options INTERFACE)
if(MSVC)
  target_compile_options(sim_options INTERFACE /W4 /permissive- /fp:precise /utf-8)
else()
  # -ffp-contract=off: no fused multiply-add contraction, keeps results reproducible.
  # Never add -ffast-math to this project.
  target_compile_options(sim_options INTERFACE -Wall -Wextra -Wpedantic -Wshadow -Wconversion
                                               -Wno-sign-conversion -ffp-contract=off)
endif()

add_subdirectory(core)

if(SIM_BUILD_APPS)
  add_subdirectory(apps/simplan)
endif()

if(SIM_BUILD_TESTS)
  enable_testing()
  add_subdirectory(tests)
endif()
