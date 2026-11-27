set(SIM_TESTS planner time ephemeris chebyshev determinism golden)

foreach(name IN LISTS SIM_TESTS)
  add_executable(test_${name} test_${name}.cpp)
  target_link_libraries(test_${name} PRIVATE sim::core sim_options)
  add_test(NAME ${name} COMMAND test_${name})
  set_tests_properties(${name} PROPERTIES SKIP_RETURN_CODE 77)
endforeach()

target_compile_definitions(test_golden PRIVATE SIM_GOLDEN_DIR="${CMAKE_CURRENT_SOURCE_DIR}/golden")
