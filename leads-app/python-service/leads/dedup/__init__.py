"""Cross-portal duplicate detection (module 4): one real property behind several ads.

Pipeline: blocking -> field comparison -> Fellegi-Sunter scoring (parameters learned by EM)
-> guarded clustering -> canonical listing. See each module's docstring for the why.
"""
