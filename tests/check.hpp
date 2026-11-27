#pragma once

// Minimal test helpers (no external dependency, see docs/ENTSCHEIDUNGEN.md E-004).
// Each test executable registers cases with TEST_CASE and ends with RUN_TESTS().

#include <cmath>
#include <cstdio>
#include <functional>
#include <string>
#include <vector>

namespace check {

struct Case {
    const char* name;
    std::function<void()> fn;
};

inline std::vector<Case>& registry() {
    static std::vector<Case> cases;
    return cases;
}

inline int& failures() {
    static int count = 0;
    return count;
}

struct Registrar {
    Registrar(const char* name, std::function<void()> fn) { registry().push_back({name, std::move(fn)}); }
};

// Exit code 77 marks a skipped test for CTest (SKIP_RETURN_CODE).
struct Skip {
    std::string reason;
};

inline int run_all() {
    int skipped = 0;
    for (const auto& c : registry()) {
        const int before = failures();
        try {
            c.fn();
        } catch (const Skip& s) {
            std::printf("[SKIP] %s: %s\n", c.name, s.reason.c_str());
            ++skipped;
            continue;
        } catch (const std::exception& e) {
            std::printf("[FAIL] %s: unexpected exception: %s\n", c.name, e.what());
            ++failures();
        }
        std::printf("[%s] %s\n", failures() == before ? " OK " : "FAIL", c.name);
    }
    std::printf("%d case(s), %d failure(s), %d skipped\n", static_cast<int>(registry().size()),
                failures(), skipped);
    if (failures() > 0) return 1;
    if (skipped == static_cast<int>(registry().size()) && skipped > 0) return 77;
    return 0;
}

}  // namespace check

#define CHECK_CONCAT_INNER(a, b) a##b
#define CHECK_CONCAT(a, b) CHECK_CONCAT_INNER(a, b)

#define TEST_CASE(name)                                                                   \
    static void CHECK_CONCAT(test_fn_, __LINE__)();                                       \
    static const check::Registrar CHECK_CONCAT(test_reg_, __LINE__)(name,                \
                                                                    CHECK_CONCAT(test_fn_, __LINE__)); \
    static void CHECK_CONCAT(test_fn_, __LINE__)()

#define CHECK(cond)                                                                \
    do {                                                                           \
        if (!(cond)) {                                                             \
            std::printf("  %s:%d: CHECK(%s) failed\n", __FILE__, __LINE__, #cond); \
            ++check::failures();                                                   \
        }                                                                          \
    } while (0)

// |actual - expected| <= tol
#define CHECK_NEAR(actual, expected, tol)                                                     \
    do {                                                                                      \
        const double check_a_ = (actual);                                                     \
        const double check_e_ = (expected);                                                   \
        if (!(std::fabs(check_a_ - check_e_) <= (tol))) {                                     \
            std::printf("  %s:%d: %s = %.12g, expected %.12g (tol %.3g)\n", __FILE__, __LINE__, \
                        #actual, check_a_, check_e_, static_cast<double>(tol));               \
            ++check::failures();                                                              \
        }                                                                                     \
    } while (0)

// Relative tolerance.
#define CHECK_REL(actual, expected, rel_tol) \
    CHECK_NEAR(actual, expected, std::fabs(static_cast<double>(expected)) * (rel_tol))

#define SKIP(reason) throw check::Skip{reason}

#define RUN_TESTS() \
    int main() { return check::run_all(); }
