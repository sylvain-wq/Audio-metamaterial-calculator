# -*- coding: utf-8 -*-
"""
Moteur de calcul pour absorbeurs acoustiques à métamatériaux (réseaux de
résonateurs quart d'onde avec pertes thermovisqueuses).

Convention temporelle : e^{+j·omega·t}  (ondes propagatives e^{-j·k·x},
pertes => Im(k) < 0).

Références :
- Zwikker & Kosten / Stinson, JASA 89, 550 (1991) : tubes circulaires,
  fentes et sections rectangulaires avec pertes viscothermiques.
- Yang, Chen, Fu, Sheng, Mater. Horiz. 4, 673 (2017) : règle d'accord
  logarithmique, limite de causalité.
- Jiménez, Groby, Romero-García (2021), chap. TMM : corrections d'extrémité.
"""

from dataclasses import dataclass, field

import numpy as np
from scipy.special import jv


# ---------------------------------------------------------------------------
# Propriétés de l'air
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Air:
    """Propriétés de l'air (défaut : 20 °C, 1 atm)."""
    rho0: float = 1.204        # masse volumique [kg/m^3]
    c0: float = 343.0          # célérité [m/s]
    eta: float = 1.813e-5      # viscosité dynamique [Pa.s]
    gamma: float = 1.4         # rapport des chaleurs spécifiques
    Pr: float = 0.71           # nombre de Prandtl
    P0: float = 101325.0       # pression statique [Pa]

    @property
    def Z0(self) -> float:
        """Impédance caractéristique de l'air [Pa.s/m]."""
        return self.rho0 * self.c0

    @property
    def nu(self) -> float:
        """Viscosité cinématique [m^2/s]."""
        return self.eta / self.rho0

    @property
    def nu_t(self) -> float:
        """Diffusivité 'thermique équivalente' nu' = nu/Pr [m^2/s]."""
        return self.nu / self.Pr


AIR = Air()


# ---------------------------------------------------------------------------
# Modèles de conduits avec pertes thermovisqueuses
# Chaque fonction renvoie (rho_eff, K_eff) complexes pour un vecteur omega.
# ---------------------------------------------------------------------------

def duct_circular(omega: np.ndarray, r: float, air: Air = AIR):
    """Tube circulaire de rayon r — modèle Zwikker-Kosten/Stinson."""
    omega = np.asarray(omega, dtype=float)
    s = r * np.sqrt(air.rho0 * omega / air.eta)
    sv = s * np.sqrt(-1j)
    st = s * np.sqrt(-1j * air.Pr)
    Fv = 2.0 * jv(1, sv) / (sv * jv(0, sv))
    Ft = 2.0 * jv(1, st) / (st * jv(0, st))
    rho_eff = air.rho0 / (1.0 - Fv)
    K_eff = air.gamma * air.P0 / (1.0 + (air.gamma - 1.0) * Ft)
    return rho_eff, K_eff


def duct_slit(omega: np.ndarray, h: float, air: Air = AIR):
    """Fente de largeur h (entre deux plans parallèles)."""
    omega = np.asarray(omega, dtype=float)
    Gv = np.sqrt(1j * omega * air.rho0 / air.eta)
    Gt = np.sqrt(1j * omega * air.Pr * air.rho0 / air.eta)
    Fv = np.tanh(Gv * h / 2.0) / (Gv * h / 2.0)
    Ft = np.tanh(Gt * h / 2.0) / (Gt * h / 2.0)
    rho_eff = air.rho0 / (1.0 - Fv)
    K_eff = air.gamma * air.P0 / (1.0 + (air.gamma - 1.0) * Ft)
    return rho_eff, K_eff


def _ctanh(z: np.ndarray) -> np.ndarray:
    """tanh complexe protégé contre l'overflow (tanh(z) -> 1 si Re z >> 1)."""
    z = np.asarray(z, dtype=complex)
    safe = np.where(np.real(z) > 20.0, 20.0 + 1j * np.imag(z), z)
    return np.where(np.real(z) > 20.0, 1.0 + 0j, np.tanh(safe))


def duct_rectangular(omega: np.ndarray, a: float, b: float,
                     n_modes: int = None, air: Air = AIR):
    """Conduit rectangulaire de section (2a) x (2b) — somme modale de
    Stinson (1991). a et b sont les DEMI-largeurs.

    Forme semi-analytique : la somme interne sur beta_k est évaluée
    exactement via  sum_k 1/(beta_k^2 + c) = (b/(2 sqrt(c))) tanh(b sqrt(c)),
    il ne reste qu'une somme sur alpha_j = (j+1/2) pi/a :

    F(s_d) = (4 s_d/(a^2 b^2)) * sum_j (1/alpha_j^2) * (1/c_j)
             * [b^2/2 - (b/(2 sqrt(c_j))) tanh(b sqrt(c_j))],  c_j = alpha_j^2 + s_d
    avec s_d = j omega / nu (visqueux) ou j omega Pr / nu (thermique).
    rho_eff = rho0 / F_v ; K_eff = gamma P0 / (gamma - (gamma-1) F_t).

    Le nombre de modes est choisi automatiquement pour converger
    (alpha_max^2 >> |s_d|).
    """
    omega = np.asarray(omega, dtype=float)
    if n_modes is None:
        s_max = np.max(omega) / air.nu
        n_modes = max(40, int(np.ceil(4.0 * np.sqrt(s_max) * a / np.pi)))
    alpha2 = (((np.arange(n_modes) + 0.5) * np.pi / a) ** 2)[None, :]

    def F_of(s_d):
        s = s_d[:, None]
        c = alpha2 + s
        sq = np.sqrt(c)
        inner = (1.0 / c) * (b * b / 2.0 - (b / (2.0 * sq)) * _ctanh(b * sq))
        return (4.0 * s_d / (a * a * b * b)) * np.sum(inner / alpha2, axis=1)

    Fv = F_of(1j * omega / air.nu)
    Ft = F_of(1j * omega * air.Pr / air.nu)
    rho_eff = air.rho0 / Fv
    K_eff = air.gamma * air.P0 / (air.gamma - (air.gamma - 1.0) * Ft)
    return rho_eff, K_eff


def wavenumber_impedance(omega, rho_eff, K_eff):
    """k complexe (Im(k) <= 0) et impédance caractéristique Zc du conduit."""
    k = omega * np.sqrt(rho_eff / K_eff)
    k = np.where(np.imag(k) > 0, -k, k)
    Zc = np.sqrt(rho_eff * K_eff)
    Zc = np.where(np.real(Zc) < 0, -Zc, Zc)
    return k, Zc


# ---------------------------------------------------------------------------
# Corrections d'extrémité
# ---------------------------------------------------------------------------

def end_correction_radiation(r: float, phi: float) -> float:
    """Correction d'extrémité (masse rayonnée) d'un tube de rayon r
    débouchant dans un réseau de fraction surfacique phi.
    dl = 0.82 * (1 - 1.35 eps + 0.31 eps^3) * r, eps = sqrt(phi).
    (Jiménez/Groby 2021 ; pour un tube isolé dl -> 0.85 r.)"""
    eps = np.sqrt(phi)
    return 0.82 * (1.0 - 1.35 * eps + 0.31 * eps ** 3) * r


# ---------------------------------------------------------------------------
# Résonateur quart d'onde et panneau
# ---------------------------------------------------------------------------

@dataclass
class QuarterWaveChannel:
    """Canal quart d'onde rigide au fond.

    geometry : 'circular' (dim = rayon r), 'square' (dim = côté w)
               ou 'slit' (dim = largeur h).
    length   : longueur géométrique du canal [m].
    surface_fraction : fraction de la surface du panneau occupée par la
                       bouche de CE canal (phi_n).
    """
    geometry: str
    dim: float
    length: float
    surface_fraction: float
    end_correction: float = None  # None => calcul automatique
    loss_factor: float = 1.0      # pertes x N (mousse dans le canal, rugosité)

    def cross_section(self) -> float:
        if self.geometry == "circular":
            return np.pi * self.dim ** 2
        if self.geometry == "square":
            return self.dim ** 2
        raise ValueError(f"section indéfinie pour {self.geometry}")

    def effective_radius(self) -> float:
        """Rayon du disque de même aire (pour la correction d'extrémité)."""
        if self.geometry == "circular":
            return self.dim
        if self.geometry == "square":
            return self.dim / np.sqrt(np.pi)
        if self.geometry == "slit":
            return self.dim / 2.0
        raise ValueError(self.geometry)

    def impedance(self, omega: np.ndarray, air: Air = AIR) -> np.ndarray:
        """Impédance d'entrée (rapportée à la section du canal), convention
        e^{+jwt} : Z = -j Zc cot(kL) + j omega rho0 dl."""
        if self.geometry == "circular":
            rho_eff, K_eff = duct_circular(omega, self.dim, air)
        elif self.geometry == "square":
            half = self.dim / 2.0
            rho_eff, K_eff = duct_rectangular(omega, half, half, air=air)
        elif self.geometry == "slit":
            rho_eff, K_eff = duct_slit(omega, self.dim, air)
        else:
            raise ValueError(self.geometry)
        k, Zc = wavenumber_impedance(omega, rho_eff, K_eff)
        if self.loss_factor != 1.0:
            k = np.real(k) + 1j * np.imag(k) * self.loss_factor
        dl = self.end_correction
        if dl is None:
            dl = end_correction_radiation(self.effective_radius(),
                                          self.surface_fraction)
        Z = -1j * Zc / np.tan(k * self.length) + 1j * omega * air.rho0 * dl
        return Z


@dataclass
class Panel:
    """Panneau = réseau de canaux en parallèle, adossé à un fond rigide.

    screen_resistance : résistance d'écoulement normalisée (R_s/Z0) d'un
    écran résistif fin (mousse, voile, maille) placé devant les bouches.
    Il comble les creux entre résonances (« valley-filling », Yang 2017 /
    AES 148). 0 = pas d'écran.
    """
    channels: list = field(default_factory=list)
    screen_resistance: float = 0.0

    def surface_impedance(self, omega: np.ndarray, air: Air = AIR):
        """Impédance de surface du panneau (moyenne parallèle pondérée).
        La fraction non occupée par des bouches de canaux est rigide."""
        inv_Z = np.zeros_like(omega, dtype=complex)
        for ch in self.channels:
            inv_Z += ch.surface_fraction / ch.impedance(omega, air)
        Z = 1.0 / inv_Z
        if self.screen_resistance:
            Z = Z + self.screen_resistance * air.Z0
        return Z

    def absorption(self, freqs: np.ndarray, air: Air = AIR):
        """Coefficient d'absorption en incidence normale."""
        omega = 2.0 * np.pi * np.asarray(freqs, dtype=float)
        Z = self.surface_impedance(omega, air)
        R = (Z - air.Z0) / (Z + air.Z0)
        return 1.0 - np.abs(R) ** 2


# ---------------------------------------------------------------------------
# Limite de causalité et règles de conception (Yang/Sheng 2017)
# ---------------------------------------------------------------------------

def causal_min_thickness(freqs: np.ndarray, absorption: np.ndarray,
                         Beff_over_B0: float = 1.0, air: Air = AIR) -> float:
    """Épaisseur minimale imposée par la causalité :
    d_min = (1/4pi^2) (B_eff/B0) |integrale ln(1-A) d lambda|."""
    lam = air.c0 / np.asarray(freqs, dtype=float)
    A = np.clip(np.asarray(absorption, dtype=float), 0.0, 1.0 - 1e-12)
    order = np.argsort(lam)
    integral = np.trapezoid(np.log(1.0 - A[order]), lam[order])
    return abs(integral) * Beff_over_B0 / (4.0 * np.pi ** 2)


def causal_min_thickness_flat(f_low: float, f_high: float, A: float,
                              Beff_over_B0: float = 1.0,
                              air: Air = AIR) -> float:
    """d_min pour une absorption plate A sur [f_low, f_high]."""
    lam_max = air.c0 / f_low
    lam_min = air.c0 / f_high
    return abs(np.log(1.0 - A)) * (lam_max - lam_min) * Beff_over_B0 \
        / (4.0 * np.pi ** 2)


def log_spaced_frequencies(f_c: float, N: int, phi_d: float = 0.832):
    """Règle d'accord de Yang/Sheng : f_n = f_c exp(2 phi_d (n-1)/N)."""
    n = np.arange(N)
    return f_c * np.exp(2.0 * phi_d * n / N)


def quarter_wave_length(f: float, dl: float = 0.0, air: Air = AIR) -> float:
    """Longueur géométrique d'un quart d'onde accordé à f (corr. incluse)."""
    return air.c0 / (4.0 * f) - dl


def critical_coupling_radius(R0: float, f: float, air: Air = AIR) -> float:
    """Rayon de canal réalisant le couplage critique pour une cellule de
    rayon R0 à la fréquence f (tube large, r >> delta_v) :
    r^3 = R0^2 (K_t/4) sqrt(pi eta / (rho0 f)),
    K_t = 1 + (gamma-1)/sqrt(Pr)."""
    K_t = 1.0 + (air.gamma - 1.0) / np.sqrt(air.Pr)
    return (R0 ** 2 * (K_t / 4.0)
            * np.sqrt(np.pi * air.eta / (air.rho0 * f))) ** (1.0 / 3.0)
