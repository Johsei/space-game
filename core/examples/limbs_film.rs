use sim::limbs::*;
use sim::vec3::Vec3;
fn main() {
    let what = std::env::args().nth(1).unwrap();
    let g = if what == "moon" { 1.62 } else { 9.81 };
    let mut c = Cue {
        task: Task::Stand,
        r: Vec3::ZERO,
        v: Vec3::ZERO,
        heading: 0.0,
        pitch: 0.0,
        up: 0.0,
        low: 0.0,
        felt: Vec3::new(0.0, -g, 0.0),
        adrift: false,
    };
    let mut b = Body::new(Build::MAN, &c);
    let dt = 1.0 / 60.0;
    for n in 0..480 {
        let t = n as f64 * dt;
        let want = match what.as_str() {
            "walk" => {
                if t < 1.0 || t > 5.0 {
                    Vec3::ZERO
                } else {
                    Vec3::new(1.4, 0.0, 0.0)
                }
            }
            "run" => {
                if t < 1.0 || t > 4.0 {
                    Vec3::ZERO
                } else {
                    Vec3::new(4.2, 0.0, 0.0)
                }
            }
            "side" => {
                if t < 1.0 || t > 4.0 {
                    Vec3::ZERO
                } else {
                    Vec3::new(0.0, 0.0, -1.4)
                }
            }
            "moon" => {
                if t < 1.0 {
                    Vec3::ZERO
                } else {
                    Vec3::new(2.6, 0.0, 0.0)
                }
            }
            _ => Vec3::ZERO,
        };
        if what == "float" {
            c.task = Task::Float;
            if (1.0..1.5).contains(&t) {
                c.v.x = (t - 1.0) * 4.0
            }
            if t > 3.0 {
                c.v.x = 0.0
            }
        }
        if what == "turn" && t > 1.0 {
            c.heading = (t - 1.0) * 1.5;
        }
        if what == "push" && n == 60 {
            b.hit(1.3, Vec3::new(1.6, 0.0, 0.6));
        }
        if what == "fall" && n == 60 {
            b.hit(1.3, Vec3::new(-2.0, 0.0, 0.5));
            c.task = Task::Limp;
        }
        if what != "float" {
            c.v = c.v + (want - c.v) * (1.0 - (-9.0 * dt as f64).exp());
        }
        c.r = c.r + c.v * dt;
        b.step(dt, &c, None, |_| false);
        let p: Vec<String> = b
            .points()
            .iter()
            .map(|p| format!("{:.4},{:.4},{:.4}", p.x, p.y, p.z))
            .collect();
        println!(
            "{:.3} {} {}",
            t,
            b.grounded().map(|g| if g { "1" } else { "0" }).join(""),
            p.join(" ")
        );
    }
}
