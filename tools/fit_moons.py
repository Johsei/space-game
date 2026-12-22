#!/usr/bin/env python3
"""Fit simple Kepler orbits to the large moons of the giant planets (AP-13b, sim::scene::MOONS).

Loads JPL Horizons vectors 2020-2050 (step 11 d) relative to each planet and fits: orbit pole
with a linear drift, mean longitude, mean motion, semi-major axis and eccentricity to first
order. Prints one line per moon: pole ra, dec (deg), their rates (deg/century), longitude at
J2000 (deg), rate (deg/day), radius (km), e sin w, e cos w, and the largest error.

    python3 tools/fit_moons.py        # needs numpy, scipy and access to ssd.jpl.nasa.gov
"""
import numpy as np
from scipy.optimize import least_squares

from fetch_horizons import MOONS, fetch

J = 2451545.0
P = {501: 1.769138, 502: 3.551181, 503: 7.154553, 504: 16.689017, 606: 15.945421,
     703: 8.705869, 801: 5.876854}


def model(p,t):
    # pole ra,dec (deg) + rate /century ; n deg/day ; l0 ; a ; h,k
    ra,dec,ra1,dec1,l0,n,a,h,k=p
    T=t/36525
    r=np.radians(ra+ra1*T); de=np.radians(dec+dec1*T)
    pole=np.stack([np.cos(de)*np.cos(r),np.cos(de)*np.sin(r),np.sin(de)],1)
    node=np.stack([-np.sin(r),np.cos(r),0*r],1)
    y=np.cross(pole,node)
    L=np.radians(l0+n*t)
    # first order in e: v = L + 2(k sinL - h cosL), r = a(1 - k cosL - h sinL)
    v=L+2*(k*np.sin(L)-h*np.cos(L)); R=a*(1-k*np.cos(L)-h*np.sin(L))
    return R[:,None]*(np.cos(v)[:,None]*node+np.sin(v)[:,None]*y)
for k, center in MOONS.items():
    rows = fetch(k, "2020-01-01", "2050-01-01", "11 d", center)
    A=np.array([[float(x) for x in r[1:5]] for r in rows]); V=np.array([[float(x) for x in r[5:8]] for r in rows])
    t=A[:,0]-J; X=A[:,1:]; a=np.linalg.norm(X,axis=1).mean()
    w=np.cross(X,V); w/=np.linalg.norm(w,axis=1)[:,None]; m=w.mean(0); m/=np.linalg.norm(m)
    ra=np.degrees(np.arctan2(m[1],m[0]))%360; dec=np.degrees(np.arcsin(m[2]))
    node=np.array([-np.sin(np.radians(ra)),np.cos(np.radians(ra)),0]); y=np.cross(m,node)
    lam=np.degrees(np.arctan2(X@y,X@node))
    n0=360/P[k]; best=None
    ns=n0+np.linspace(-0.02,0.02,80001)
    # coarse n via periodogram
    z=np.exp(1j*np.radians(lam)); sc=np.array([abs((z*np.exp(-1j*np.radians(((q*t)%360)))).mean()) for q in ns])
    n=ns[sc.argmax()]; l0=np.degrees(np.angle((z*np.exp(-1j*np.radians((n*t)%360))).mean()))
    f=lambda p:((model(p,t)-X)/a).ravel()
    s=least_squares(f,[ra,dec,0,0,l0%360,n,a,0,0],x_scale=[1,1,1,1,1,1e-4,a,.01,.01])
    e=np.linalg.norm(model(s.x,t)-X,axis=1)
    p=s.x; print(k,[float(f"{v:.9g}") for v in p],"period",360/p[5],"max err km %.0f = %.2f deg"%(e.max(),np.degrees(e.max()/a)))
