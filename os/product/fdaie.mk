# FDAIE OS: camada de produto que se junta a uma árvore AOSP ou LineageOS.
# Requer árvore completa. Herdar no makefile do aparelho, depois da linha do LineageOS:
#   $(call inherit-product-if-exists, vendor/fdaie/os/product/fdaie.mk)
# (o caminho vendor/fdaie vem de os/local_manifests/fdaie.xml)

FDAIE_OS_DIR := $(patsubst %/product/,%,$(dir $(lastword $(MAKEFILE_LIST))))
FDAIE_OS_VERSION := 0.1.0

# Launcher NOTHING (app privilegiada) e overlays de tema do sistema.
PRODUCT_PACKAGES += \
    FDAIENothing \
    FDAIEFrameworkOverlay \
    FDAIESystemUIOverlay

# Estado inicial dos overlays (activos e mutáveis).
PRODUCT_COPY_FILES += \
    $(FDAIE_OS_DIR)/overlay/config/fdaie.xml:$(TARGET_COPY_OUT_PRODUCT)/overlay/config/fdaie.xml

# Se a árvore já instala /product/overlay/config/config.xml, definir
# FDAIE_OVERLAY_CONFIG_PROPRIO := false e acrescentar <merge path="fdaie.xml"/> ao existente.
ifneq ($(FDAIE_OVERLAY_CONFIG_PROPRIO),false)
PRODUCT_COPY_FILES += \
    $(FDAIE_OS_DIR)/overlay/config/config.xml:$(TARGET_COPY_OUT_PRODUCT)/overlay/config/config.xml
endif

# Identificação da versão do FDAIE OS (lida pelo NOTHING em Definições, Sobre).
PRODUCT_PRODUCT_PROPERTIES += \
    ro.fdaie.os.version=$(FDAIE_OS_VERSION)
