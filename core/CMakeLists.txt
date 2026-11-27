add_library(sim_core
  src/time.cpp
  src/planner.cpp
  src/bodies.cpp
  src/analytic_ephemeris.cpp
  src/chebyshev.cpp
)
add_library(sim::core ALIAS sim_core)

target_include_directories(sim_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
target_link_libraries(sim_core PRIVATE sim_options)
