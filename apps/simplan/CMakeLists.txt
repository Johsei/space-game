add_executable(simplan main.cpp)
target_link_libraries(simplan PRIVATE sim::core sim_options)
