  _rebuildProps() {
    const counters = new Map();

    for (const id of this.propMeshes.keys()) {
      counters.set(id, 0);
    }

    this._fountains = [];

    const push = (
      id,
      x,
      y,
      z,
      scaleX = 1,
      scaleY = 1,
      scaleZ = 1,
      rotationY = 0,
      color = null
    ) => {
      const mesh = this.propMeshes.get(id);

      if (!mesh) {
        return;
      }

      const index = counters.get(id);

      if (index >= MAX_PROPS) {
        return;
      }

      this._dummy.position.set(x, y, z);
      this._dummy.rotation.set(0, rotationY, 0);
      this._dummy.scale.set(scaleX, scaleY, scaleZ);
      this._dummy.updateMatrix();

      mesh.setMatrixAt(index, this._dummy.matrix);

      if (color && mesh.instanceColor) {
        this._color.set(color);
        mesh.setColorAt(index, this._color);
      }

      counters.set(id, index + 1);
    };

    for (let z = 0; z < MapGrid.height; z += 1) {
      for (let x = 0; x < MapGrid.width; x += 1) {
        const tile = MapGrid.getTile(x, z);

        if (!tile || tile.overlay === TILE_OVERLAY.NONE) {
          continue;
        }

        if (
          tile.overlay === TILE_OVERLAY.BENCH ||
          tile.overlay === TILE_OVERLAY.FOUNTAIN
        ) {
          continue;
        }

        const world = MapGrid.tileToWorld(x, z);
        const top = TILE_TOP[tile.base] || 0;

        switch (tile.overlay) {
          case TILE_OVERLAY.FIR:
            push("firTrunk", world.x, top + 0.16, world.z);
            push("firCrown", world.x, top + 0.78, world.z);
            break;

          case TILE_OVERLAY.DRIVEWAY:
            push("roofPlate", world.x, top + 0.014, world.z, 0.94, 1, 0.94);
            push("stripe", world.x, top + 0.05, world.z - 0.24, 1.6, 1, 0.28);
            push("stripe", world.x, top + 0.05, world.z + 0.24, 1.6, 1, 0.28);
            break;

          case TILE_OVERLAY.CROSSWALK:
            for (let i = -1; i <= 1; i += 1) {
              push("stripe", world.x + i * 0.28, top + 0.02, world.z);
            }
            break;

          case TILE_OVERLAY.TRAFFIC_LIGHT:
            push("pole", world.x, top + 0.5, world.z);
            push("head", world.x, top + 1.1, world.z, 1, 1, 1, 0, 0x39d353);
            break;

          case TILE_OVERLAY.STREET_LAMP:
            push("pole", world.x, top + 0.5, world.z);
            push("lampBulb", world.x, top + 1.05, world.z);
            break;

          case TILE_OVERLAY.PRINT_STATION:
            push("disc", world.x, top + 0.03, world.z, 1, 1, 1, 0, 0xffd34d);
            break;

          case TILE_OVERLAY.BUS_STOP:
            for (const [dx, dz] of [
              [-0.35, -0.35],
              [0.35, -0.35],
              [-0.35, 0.35],
              [0.35, 0.35]
            ]) {
              push("pillar", world.x + dx, top + 0.3, world.z + dz);
            }

            push("roofPlate", world.x, top + 0.63, world.z, 0.95, 1, 0.95);
            push("sign", world.x + 0.4, top + 0.5, world.z + 0.4);
            break;

          case TILE_OVERLAY.DOCK_SIDE:
            push("pole", world.x, top + 0.22, world.z, 1, 0.45, 1);
            push("sign", world.x, top + 0.45, world.z);
            break;

          case TILE_OVERLAY.DOCK_WATER:
            push("roofPlate", world.x, 0.06, world.z, 0.9, 1, 0.9);
            break;

          default:
            break;
        }
      }
    }

    const parks = BuildingRegistry.getBuildingsByType("park");

    for (const park of parks) {
      this._pushPark(push, park);
    }

    for (const [id, mesh] of this.propMeshes.entries()) {
      mesh.count = counters.get(id) || 0;
      mesh.instanceMatrix.needsUpdate = true;

      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }