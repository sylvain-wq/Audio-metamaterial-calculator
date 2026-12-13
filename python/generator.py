# -*- coding: utf-8 -*-
"""
Générateur paramétrique d'absorbeurs à métamatériaux (v2, deux modes).

MODE 'duct'  — absorbeur en bout de conduit (type KEF MAT) : l'onde arrive
               par un conduit de diamètre d_duct ; l'adaptation d'impédance
               se fait sur la section du conduit. Le diamètre D du disque
               ne sert qu'à replier les canaux.
MODE 'panel' — panneau en incidence normale (type Yang 2017) : une
               supercellule de N canaux uniques est répétée pour paver la
               face ; l'adaptation se fait sur la surface du panneau.

Sorties : canaux (nombre, section, longueurs, accords), courbe alpha(f)
prédite, épaisseur estimée, limite de causalité, avertissements.
"""

from dataclasses import dataclass, field

import numpy as np

from metamat_engine import (
    AIR, Air, causal_min_thickness_flat, duct_rectangular,
    end_correction_radiation, quarter_wave_length, wavenumber_impedance,
)


@dataclass(frozen=True)
class Printer:
    """Contraintes d'impression FDM amateur."""
    min_channel: float = 2.0e-3    # largeur minimale de canal imprimable [m]
    wall: float = 0.8e-3           # épaisseur de paroi (2 passes de 0,4) [m]
    plate: float = 1.2e-3          # épaisseur des plaques de fond/face [m]
    bed: float = 0.22              # côté du plateau [m]
    max_height: float = 0.25       # hauteur d'impression max [m]
    packing: float = 0.6           # rendement de remplissage d'une couche
                                   # par les serpentins (coudes, raccords)


def _array_absorption(omega, w, lengths, phi_n, dl, loss_factor,
                      screen=0.0, air=AIR):
    """Absorption d'un réseau de canaux carrés identiques en section.

    Vectorisé : les propriétés viscothermiques de la section (identique
    pour tous les canaux) ne sont calculées qu'une fois.
    """
    rho_eff, K_eff = duct_rectangular(omega, w / 2.0, w / 2.0, air=air)
    k, Zc = wavenumber_impedance(omega, rho_eff, K_eff)
    if loss_factor != 1.0:
        k = np.real(k) + 1j * np.imag(k) * loss_factor
    kL = k[None, :] * np.asarray(lengths)[:, None]          # [n, w]
    Zn = -1j * Zc[None, :] / np.tan(kL) \
        + 1j * omega[None, :] * air.rho0 * dl               # [n, w]
    inv_Z = np.sum(np.asarray(phi_n)[:, None] / Zn, axis=0)
    Z = 1.0 / inv_Z + screen * air.Z0
    R = (Z - air.Z0) / (Z + air.Z0)
    return 1.0 - np.abs(R) ** 2


@dataclass
class Design:
    """Résultat d'une conception."""
    mode: str
    D: float
    f1: float
    f2: float
    channel_width: float
    frequencies: np.ndarray
    lengths: np.ndarray
    phi_each: np.ndarray           # fraction de la surface de référence
    end_correction: float
    loss_factor: float
    phi_total: float
    d_min_causal: float
    n_layers: int
    thickness: float
    duct_diameter: float = None
    supercell: float = None        # côté de la supercellule (mode panel)
    screen_resistance: float = 0.0
    warnings: list = field(default_factory=list)

    def absorption(self, freqs: np.ndarray) -> np.ndarray:
        omega = 2.0 * np.pi * np.asarray(freqs, dtype=float)
        return _array_absorption(omega, self.channel_width, self.lengths,
                                 self.phi_each, self.end_correction,
                                 self.loss_factor,
                                 screen=self.screen_resistance)

    def summary(self) -> str:
        L = self.lengths
        head = (f"Absorbeur '{self.mode}' — bande cible "
                f"{self.f1:.0f}-{self.f2:.0f} Hz")
        if self.mode == "duct":
            head += (f"\n  conduit Ø {self.duct_diameter*1e3:.0f} mm, "
                     f"disque de repliement Ø {self.D*1e3:.0f} mm")
        else:
            head += (f"\n  face Ø {self.D*1e3:.0f} mm, supercellule de "
                     f"{self.supercell*1e3:.0f} mm répétée")
        lines = [
            head,
            f"  canaux           : {len(L)} x section carrée "
            f"{self.channel_width*1e3:.1f} mm "
            f"(adaptation phi = {self.phi_total:.2f})",
            f"  longueurs        : {L.min()*1e3:.0f} à {L.max()*1e3:.0f} mm "
            f"(total {L.sum()*1e2:.0f} cm)",
            f"  accords          : {self.frequencies[0]:.0f} à "
            f"{self.frequencies[-1]:.0f} Hz (fondamentaux)",
            f"  épaisseur causale: {self.d_min_causal*1e3:.1f} mm (minimum "
            f"théorique, absorption plate)",
            f"  pièce estimée    : {self.n_layers} couche(s), épaisseur "
            f"totale ~ {self.thickness*1e3:.1f} mm",
        ]
        for w in self.warnings:
            lines.append(f"  [!] {w}")
        return "\n".join(lines)


def _tuned_lengths(f1, f2, n, phi_d, dl, w, air):
    """Fréquences log-espacées et longueurs quart d'onde corrigées."""
    f_n = f1 * np.exp(2.0 * phi_d * np.arange(n) / n)
    f_n = np.minimum(f_n, f2)
    lengths = np.array([max(quarter_wave_length(f, air=air) - dl, 3 * w)
                        for f in f_n])
    return f_n, lengths


def design_absorber(f1: float, f2: float,
                    mode: str = "panel",
                    D: float = 0.10,
                    duct_diameter: float = None,
                    A_target: float = 0.90,
                    channel_width: float = None,
                    N: int = None,
                    phi_d: float = 0.832,
                    loss_factor: float = 1.0,
                    printer: Printer = Printer(),
                    air: Air = AIR) -> Design:
    """Conçoit un absorbeur pour la bande [f1, f2].

    mode='duct'  : absorbeur en bout de conduit (duct_diameter requis).
                   D = diamètre du disque de repliement.
    mode='panel' : panneau en incidence normale pavé par une supercellule.
                   D = diamètre (ou dimension) de la face totale.
    """
    warnings = []
    disc_area = np.pi * D ** 2 / 4.0
    d_min = causal_min_thickness_flat(f1, f2, A_target,
                                      Beff_over_B0=1.0 / 0.8, air=air)

    probe = np.linspace(f1 * 0.85, min(f2 * 1.15, 12000.0), 500)
    omega_probe = 2.0 * np.pi * probe
    band = (probe >= f1) & (probe <= f2)

    if channel_width is None:
        widths = np.arange(printer.min_channel, 6.01e-3, 0.5e-3)
    else:
        widths = [channel_width]
        if channel_width < printer.min_channel:
            warnings.append(
                f"canal de {channel_width*1e3:.1f} mm sous la limite "
                f"imprimable ({printer.min_channel*1e3:.1f} mm)")

    best = None

    if mode == "duct":
        if duct_diameter is None:
            raise ValueError("mode 'duct' : duct_diameter est requis")
        S_ref = np.pi * duct_diameter ** 2 / 4.0
        for w in widths:
            # sigma = surface totale des bouches / section du conduit
            for sigma in np.linspace(0.4, 1.0, 7):
                n = (N if N is not None
                     else max(4, int(round(sigma * S_ref / w ** 2))))
                phi_tot = n * w ** 2 / S_ref
                if phi_tot > 1.2:
                    continue
                r_eff = w / np.sqrt(np.pi)
                dl = end_correction_radiation(r_eff, min(phi_tot, 1.0))
                f_n, lengths = _tuned_lengths(f1, f2, n, phi_d, dl, w, air)
                phi_each = np.full(n, w ** 2 / S_ref)
                score = _array_absorption(
                    omega_probe, w, lengths, phi_each, dl,
                    loss_factor, air=air)[band].mean()
                if best is None or score > best[0]:
                    best = (score, w, n, phi_tot, f_n, lengths, dl, phi_each)
                if N is not None:
                    break
    else:
        # mode panel : supercellule de n canaux, phi fixé par w et la paroi
        for w in widths:
            cell = w + printer.wall
            phi_tot = (w / cell) ** 2
            n = N if N is not None else 32
            r_eff = w / np.sqrt(np.pi)
            dl = end_correction_radiation(r_eff, phi_tot)
            f_n, lengths = _tuned_lengths(f1, f2, n, phi_d, dl, w, air)
            phi_each = np.full(n, phi_tot / n)
            score = _array_absorption(
                omega_probe, w, lengths, phi_each, dl,
                loss_factor, air=air)[band].mean()
            if best is None or score > best[0]:
                best = (score, w, n, phi_tot, f_n, lengths, dl, phi_each)

    if best is None:
        raise ValueError("aucune configuration valable : élargissez le "
                         "diamètre, le conduit ou la bande")
    score, w, n, phi_tot, f_n, lengths, dl, phi_each = best
    cell = w + printer.wall

    # --- Encombrement / repliement ----------------------------------------
    if mode == "duct":
        # serpentins dans des couches planes du disque de repliement
        per_layer = printer.packing * disc_area / cell
        n_layers = max(1, int(np.ceil(lengths.sum() / per_layer)))
        thickness = n_layers * cell + printer.wall + 2 * printer.plate
        supercell = None
        if lengths.max() > per_layer:
            warnings.append(
                f"canal le plus long ({lengths.max()*1e2:.0f} cm) > capacité "
                f"d'une couche ({per_layer*1e2:.0f} cm) : repliement "
                f"multi-couches de ce canal nécessaire")
    else:
        # supercellule carrée : n canaux en grille ; les canaux descendent
        # puis se replient sous la supercellule. Épaisseur par le volume.
        side = int(np.ceil(np.sqrt(n)))
        supercell = side * cell
        volume = np.sum(lengths) * w ** 2
        thickness = volume / (printer.packing * supercell ** 2) \
            + 2 * printer.plate
        n_layers = max(1, int(round(thickness / cell)))
        n_cells = int(disc_area / supercell ** 2)
        if n_cells < 1:
            warnings.append(
                f"la face Ø {D*1e3:.0f} mm est plus petite que la "
                f"supercellule ({supercell*1e3:.0f} mm) : réduisez N ou "
                f"augmentez D")

    if mode == "duct":
        # En mode conduit, l'épaisseur causale se compare au volume des
        # canaux rapporté à la section du conduit (épaisseur équivalente).
        d_equiv = np.sum(lengths) * w ** 2 / (np.pi * duct_diameter ** 2 / 4)
        if d_equiv < d_min and score >= A_target:
            warnings.append(
                f"épaisseur équivalente ({d_equiv*1e3:.0f} mm de volume par "
                f"section de conduit) sous la limite causale "
                f"({d_min*1e3:.0f} mm) : vérifier la cohérence")
    elif thickness < d_min and score >= A_target:
        warnings.append(
            f"épaisseur estimée ({thickness*1e3:.0f} mm) sous la limite "
            f"causale ({d_min*1e3:.0f} mm) : vérifier la cohérence")
    if thickness > printer.max_height:
        warnings.append(
            f"épaisseur {thickness*1e3:.0f} mm > hauteur d'impression "
            f"({printer.max_height*1e3:.0f} mm) : pièce en plusieurs parties")
    if D > printer.bed:
        warnings.append(f"diamètre {D*1e3:.0f} mm > plateau "
                        f"{printer.bed*1e3:.0f} mm : impression en secteurs")
    if score < A_target:
        warnings.append(
            f"absorption moyenne prédite {score:.2f} < cible "
            f"{A_target:.2f} (voile résistif/mousse, bande plus étroite ou "
            f"pièce plus épaisse recommandés)")

    return Design(mode=mode, D=D, f1=f1, f2=f2, channel_width=w,
                  frequencies=f_n, lengths=lengths, phi_each=phi_each,
                  end_correction=dl, loss_factor=loss_factor,
                  phi_total=phi_tot, d_min_causal=d_min,
                  n_layers=n_layers, thickness=thickness,
                  duct_diameter=duct_diameter, supercell=supercell,
                  warnings=warnings)
