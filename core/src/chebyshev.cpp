#include "sim/chebyshev.hpp"

#include <algorithm>
#include <bit>
#include <cmath>
#include <cstring>
#include <fstream>
#include <iterator>
#include <stdexcept>

namespace sim {
namespace {

static_assert(std::endian::native == std::endian::little,
              "SGEPH reader assumes a little-endian host; add byte swapping for big-endian.");

constexpr char kMagic[8] = {'S', 'G', 'E', 'P', 'H', '\0', '\0', '\0'};
constexpr std::uint32_t kVersion = 1;

class Reader {
public:
    explicit Reader(std::span<const std::uint8_t> bytes) : bytes_(bytes) {}

    template <typename T>
    T get() {
        if (pos_ + sizeof(T) > bytes_.size()) throw std::runtime_error("SGEPH: unexpected end of data");
        T value;
        std::memcpy(&value, bytes_.data() + pos_, sizeof(T));
        pos_ += sizeof(T);
        return value;
    }
    void get_doubles(std::vector<double>& out, std::size_t n) {
        out.resize(n);
        for (auto& v : out) v = get<double>();
    }
    [[nodiscard]] bool at_end() const { return pos_ == bytes_.size(); }

private:
    std::span<const std::uint8_t> bytes_;
    std::size_t pos_ = 0;
};

template <typename T>
void put(std::vector<std::uint8_t>& out, T value) {
    const auto* p = reinterpret_cast<const std::uint8_t*>(&value);
    out.insert(out.end(), p, p + sizeof(T));
}

}  // namespace

SeriesValue chebyshev_series(std::span<const double> c, double tau) {
    // Clenshaw recurrence for the value, plus T_k'(tau) via U_{k-1}: T_k' = k U_{k-1}.
    double b1 = 0.0, b2 = 0.0;
    for (std::size_t k = c.size(); k-- > 1;) {
        const double b0 = 2.0 * tau * b1 - b2 + c[k];
        b2 = b1;
        b1 = b0;
    }
    const double value = (c.empty() ? 0.0 : c[0]) + tau * b1 - b2;

    double derivative = 0.0;
    double u_prev = 0.0;  // U_{-1}
    double u_curr = 1.0;  // U_0
    for (std::size_t k = 1; k < c.size(); ++k) {
        derivative += static_cast<double>(k) * c[k] * u_curr;
        const double u_next = 2.0 * tau * u_curr - u_prev;
        u_prev = u_curr;
        u_curr = u_next;
    }
    return {value, derivative};
}

ChebyshevSegment fit_segment(const std::function<Vec3(double)>& position, double t0, double t1,
                             std::uint32_t degree) {
    constexpr double kPi = 3.141592653589793238462643383279502884;
    const std::size_t n = degree + 1u;
    std::vector<Vec3> samples(n);
    std::vector<double> nodes(n);
    for (std::size_t j = 0; j < n; ++j) {
        nodes[j] = std::cos(kPi * (static_cast<double>(j) + 0.5) / static_cast<double>(n));
        const double t = t0 + 0.5 * (nodes[j] + 1.0) * (t1 - t0);
        samples[j] = position(t);
    }
    ChebyshevSegment s;
    s.t0 = t0;
    s.t1 = t1;
    s.cx.assign(n, 0.0);
    s.cy.assign(n, 0.0);
    s.cz.assign(n, 0.0);
    // Discrete orthogonality: c_k = (2/n) * sum_j f(x_j) T_k(x_j), with c_0 halved.
    for (std::size_t k = 0; k < n; ++k) {
        double sx = 0.0, sy = 0.0, sz = 0.0;
        for (std::size_t j = 0; j < n; ++j) {
            const double tk = std::cos(static_cast<double>(k) * kPi * (static_cast<double>(j) + 0.5) /
                                       static_cast<double>(n));
            sx += samples[j].x * tk;
            sy += samples[j].y * tk;
            sz += samples[j].z * tk;
        }
        const double scale = (k == 0 ? 1.0 : 2.0) / static_cast<double>(n);
        s.cx[k] = sx * scale;
        s.cy[k] = sy * scale;
        s.cz[k] = sz * scale;
    }
    return s;
}

StateVector ChebyshevSegment::evaluate(double t) const {
    const double half_span = 0.5 * (t1 - t0);
    const double tau = (t - t0) / half_span - 1.0;
    const auto x = chebyshev_series(cx, tau);
    const auto y = chebyshev_series(cy, tau);
    const auto z = chebyshev_series(cz, tau);
    return {{x.value, y.value, z.value},
            {x.derivative / half_span, y.derivative / half_span, z.derivative / half_span}};
}

StateVector ChebyshevBody::evaluate(double t) const {
    if (segments.empty() || t < segments.front().t0 || t > segments.back().t1) {
        throw std::out_of_range("ChebyshevBody: time outside coverage");
    }
    auto it = std::upper_bound(segments.begin(), segments.end(), t,
                               [](double value, const ChebyshevSegment& s) { return value < s.t1; });
    if (it == segments.end()) it = std::prev(segments.end());  // t == last t1
    return it->evaluate(t);
}

const ChebyshevBody* ChebyshevFile::find(std::uint32_t body_id) const {
    for (const auto& b : bodies) {
        if (b.body_id == body_id) return &b;
    }
    return nullptr;
}

ChebyshevFile ChebyshevFile::from_bytes(std::span<const std::uint8_t> bytes) {
    Reader r(bytes);
    char magic[8];
    for (char& ch : magic) ch = static_cast<char>(r.get<std::uint8_t>());
    if (std::memcmp(magic, kMagic, sizeof kMagic) != 0) throw std::runtime_error("SGEPH: bad magic");
    if (r.get<std::uint32_t>() != kVersion) throw std::runtime_error("SGEPH: unsupported version");

    ChebyshevFile file;
    const auto body_count = r.get<std::uint32_t>();
    file.bodies.resize(body_count);
    for (auto& body : file.bodies) {
        body.body_id = r.get<std::uint32_t>();
        body.center_id = r.get<std::uint32_t>();
        body.degree = r.get<std::uint32_t>();
        const auto segment_count = r.get<std::uint32_t>();
        const std::size_t n = body.degree + 1u;
        body.segments.resize(segment_count);
        double previous_t1 = 0.0;
        for (std::size_t i = 0; i < body.segments.size(); ++i) {
            auto& s = body.segments[i];
            s.t0 = r.get<double>();
            s.t1 = r.get<double>();
            if (!(s.t1 > s.t0)) throw std::runtime_error("SGEPH: segment with t1 <= t0");
            if (i > 0 && s.t0 != previous_t1) throw std::runtime_error("SGEPH: segments not contiguous");
            previous_t1 = s.t1;
            r.get_doubles(s.cx, n);
            r.get_doubles(s.cy, n);
            r.get_doubles(s.cz, n);
        }
    }
    if (!r.at_end()) throw std::runtime_error("SGEPH: trailing data");
    return file;
}

ChebyshevFile ChebyshevFile::read(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) throw std::runtime_error("SGEPH: cannot open " + path);
    const std::vector<std::uint8_t> bytes((std::istreambuf_iterator<char>(in)),
                                          std::istreambuf_iterator<char>());
    return from_bytes(bytes);
}

std::vector<std::uint8_t> ChebyshevFile::to_bytes() const {
    std::vector<std::uint8_t> out;
    for (char ch : kMagic) put(out, static_cast<std::uint8_t>(ch));
    put(out, kVersion);
    put(out, static_cast<std::uint32_t>(bodies.size()));
    for (const auto& body : bodies) {
        put(out, body.body_id);
        put(out, body.center_id);
        put(out, body.degree);
        put(out, static_cast<std::uint32_t>(body.segments.size()));
        const std::size_t n = body.degree + 1u;
        for (const auto& s : body.segments) {
            if (s.cx.size() != n || s.cy.size() != n || s.cz.size() != n) {
                throw std::runtime_error("SGEPH: coefficient count does not match degree");
            }
            put(out, s.t0);
            put(out, s.t1);
            for (double v : s.cx) put(out, v);
            for (double v : s.cy) put(out, v);
            for (double v : s.cz) put(out, v);
        }
    }
    return out;
}

void ChebyshevFile::write(const std::string& path) const {
    const auto bytes = to_bytes();
    std::ofstream out(path, std::ios::binary);
    if (!out) throw std::runtime_error("SGEPH: cannot write " + path);
    out.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
}

}  // namespace sim
