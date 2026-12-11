document.addEventListener('DOMContentLoaded', () => {
  const sim = new DMASimulator();
  let runTimer = null;
  let activeBulkTarget = 'IO'; // 'IO' | 'RAM'

  const editor = document.getElementById('asm-editor');
  const presetSelect = document.getElementById('preset-select');
  const statusBox = document.getElementById('asm-status');
  const bulkDrawer = document.getElementById('bulk-drawer');

  function hex2(n) {
    return '0x' + (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
  }

  function hexRaw(n) {
    return (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
  }

  function setStatus(msg, isError = false) {
    statusBox.textContent = msg;
    statusBox.classList.toggle('error', isError);
  }

  function stopAutoRun() {
    if (runTimer) {
      clearInterval(runTimer);
      runTimer = null;
      document.getElementById('btn-run').textContent = 'Run';
    }
  }

  function assembleCurrentCode() {
    stopAutoRun();
    try {
      const prog = COAAssembler.assemble(editor.value);
      sim.loadProgram(prog);
      setStatus(`Assembled ${prog.length} instructions successfully.`);
      renderAll();
      return true;
    } catch (err) {
      setStatus(err.message, true);
      return false;
    }
  }

  function loadPreset(key) {
    const preset = window.DMA_PRESETS[key];
    if (!preset) return;
    sim.clearMemory();
    preset.ioData.forEach((b, idx) => {
      sim.ioBuffer[idx] = b;
    });
    editor.value = preset.code;
    assembleCurrentCode();
  }

  function openBulkDrawer(target) {
    activeBulkTarget = target;
    document.getElementById('drawer-title').textContent =
      target === 'IO' ? 'Bulk Load I/O Peripheral Buffer (0x00–0x0F)' : 'Bulk Load Main Memory RAM (0x00–0x3F)';
    document.getElementById('drawer-offset').value = '0x00';
    document.getElementById('drawer-payload').value = '';
    bulkDrawer.classList.remove('hidden');
    document.getElementById('drawer-payload').focus();
  }

  function renderMemoryGrids() {
    const ramGrid = document.getElementById('ram-grid');
    ramGrid.innerHTML = '';
    for (let i = 0; i < 64; i++) {
      const cell = document.createElement('div');
      cell.className = 'mem-cell';
      if (sim.bus.lastRamHighlight === i) {
        cell.classList.add(sim.bus.highlightOwner === 'DMA' ? 'highlight-dma' : 'highlight-cpu');
      }
      cell.innerHTML = `<span class="mem-addr">${hexRaw(i)}</span><span class="mem-val">${hexRaw(sim.ram[i])}</span>`;
      cell.title = `Click to edit RAM[${hex2(i)}]`;
      cell.addEventListener('click', () => {
        const input = prompt(`Enter new hex byte for RAM[${hex2(i)}] (00-FF):`, hexRaw(sim.ram[i]));
        if (input !== null) {
          const parsed = parseInt(input.trim(), 16);
          if (!isNaN(parsed) && parsed >= 0 && parsed <= 255) {
            sim.ram[i] = parsed;
            renderMemoryGrids();
          }
        }
      });
      ramGrid.appendChild(cell);
    }

    const ioGrid = document.getElementById('io-grid');
    ioGrid.innerHTML = '';
    for (let i = 0; i < 16; i++) {
      const cell = document.createElement('div');
      cell.className = 'mem-cell';
      if (sim.bus.lastIoHighlight === i) {
        cell.classList.add('highlight-dma');
      }
      cell.innerHTML = `<span class="mem-addr">IO${hexRaw(i)}</span><span class="mem-val">${hexRaw(sim.ioBuffer[i])}</span>`;
      cell.title = `Click to edit I/O FIFO[${i}]`;
      cell.addEventListener('click', () => {
        const input = prompt(`Enter new hex byte for I/O Buffer[${i}] (00-FF):`, hexRaw(sim.ioBuffer[i]));
        if (input !== null) {
          const parsed = parseInt(input.trim(), 16);
          if (!isNaN(parsed) && parsed >= 0 && parsed <= 255) {
            sim.ioBuffer[i] = parsed;
            renderMemoryGrids();
          }
        }
      });
      ioGrid.appendChild(cell);
    }
  }

  function renderAll() {
    document.getElementById('stat-total').textContent = sim.stats.totalCycles;
    document.getElementById('stat-cpu').textContent = sim.stats.cpuCycles;
    document.getElementById('stat-dma').textContent = sim.stats.dmaCycles;
    document.getElementById('stat-stall').textContent = sim.stats.stallCycles;
    document.getElementById('stat-master').textContent = sim.bus.master;

    const strip = document.getElementById('timing-strip');
    strip.innerHTML = '';
    const recent = sim.stats.history.slice(-16);
    for (let i = 0; i < 16; i++) {
      const slot = document.createElement('div');
      const owner = recent[i] || '';
      slot.className = 'cycle-slot ' + owner;
      slot.textContent = owner ? owner[0] : '-';
      strip.appendChild(slot);
    }

    document.getElementById('reg-pc').textContent = hex2(sim.cpu.pc);
    document.getElementById('reg-ir').textContent = sim.cpu.ir;
    document.getElementById('reg-r0').textContent = hex2(sim.cpu.regs.R0);
    document.getElementById('reg-r1').textContent = hex2(sim.cpu.regs.R1);
    document.getElementById('reg-r2').textContent = hex2(sim.cpu.regs.R2);
    document.getElementById('reg-r3').textContent = hex2(sim.cpu.regs.R3);

    const cpuBlock = document.getElementById('block-cpu');
    const cpuTag = document.getElementById('cpu-state-tag');
    cpuBlock.classList.remove('active-cpu', 'stalled');
    if (sim.cpu.stalled) {
      cpuBlock.classList.add('stalled');
      cpuTag.textContent = 'STALLED (HOLD)';
    } else if (sim.cpu.halted) {
      cpuTag.textContent = 'HALTED';
    } else {
      cpuBlock.classList.add('active-cpu');
      cpuTag.textContent = 'ACTIVE';
    }

    document.getElementById('dma-mar').textContent = hex2(sim.dma.mar);
    document.getElementById('dma-wcr').textContent = sim.dma.wcr;
    const ctrlLabel = sim.dma.ctrl === 1 ? '1 (IO->RAM)' : sim.dma.ctrl === 2 ? '2 (RAM->IO)' : '0 (IDLE)';
    document.getElementById('dma-ctrl').textContent = ctrlLabel;
    document.getElementById('dma-ptr').textContent = hex2(sim.dma.ioPtr);

    const dmaBlock = document.getElementById('block-dma');
    const dmaTag = document.getElementById('dma-state-tag');
    dmaBlock.classList.toggle('active-dma', sim.bus.master === 'DMA');
    dmaTag.textContent = sim.bus.master === 'DMA' ? 'BUS MASTER' : (sim.dma.dreq ? 'PENDING' : 'STANDBY');

    const setPin = (id, label, state) => {
      const el = document.getElementById(id);
      el.textContent = `${label}: ${state ? 1 : 0}`;
      el.classList.toggle('high', Boolean(state));
    };
    setPin('pin-hold', 'HOLD', sim.dma.hold);
    setPin('pin-hlda', 'HLDA', sim.dma.hlda);
    setPin('pin-dreq', 'DREQ', sim.dma.dreq);
    setPin('pin-dack', 'DACK', sim.dma.dack);

    document.getElementById('val-addr').textContent = hex2(sim.bus.addr);
    document.getElementById('val-data').textContent = hex2(sim.bus.data);
    document.getElementById('val-ctrl').textContent = sim.bus.ctrl;
    document.getElementById('bus-activity').textContent = `${sim.bus.master} // ${sim.bus.ctrl}`;

    ['bus-addr', 'bus-data', 'bus-ctrl'].forEach(id => {
      const el = document.getElementById(id);
      el.classList.remove('cpu-bus', 'dma-bus');
      if (sim.bus.ctrl !== 'IDLE' && sim.bus.ctrl !== 'HALTED') {
        el.classList.add(sim.bus.master === 'DMA' ? 'dma-bus' : 'cpu-bus');
      }
    });

    const logList = document.getElementById('exec-log');
    logList.innerHTML = sim.logs
      .map(item => `<div class="log-entry ${item.type}">${item.message}</div>`)
      .join('');

    renderMemoryGrids();
  }

  // Custom Input Listeners (.asm file upload + Bulk I/O/RAM injectors)
  document.getElementById('file-asm-upload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      editor.value = ev.target.result;
      assembleCurrentCode();
      setStatus(`Loaded '${file.name}' and assembled successfully.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('btn-toggle-io-loader').addEventListener('click', () => openBulkDrawer('IO'));
  document.getElementById('btn-toggle-ram-loader').addEventListener('click', () => openBulkDrawer('RAM'));
  document.getElementById('btn-close-drawer').addEventListener('click', () => bulkDrawer.classList.add('hidden'));

  document.getElementById('btn-apply-bulk').addEventListener('click', () => {
    try {
      const offset = COAAssembler.parseNumber(document.getElementById('drawer-offset').value);
      if (isNaN(offset) || offset < 0) {
        throw new Error('Invalid start offset (use hex like 0x00 or decimal like 0).');
      }
      const format = document.getElementById('drawer-format').value;
      const payload = document.getElementById('drawer-payload').value;
      const bytes = COAAssembler.parseByteStream(payload, format);
      const count = sim.writeBulkBuffer(activeBulkTarget, offset, bytes);
      renderMemoryGrids();
      setStatus(`Injected ${count} byte(s) into ${activeBulkTarget} starting at ${hex2(offset)}.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  // Mode & Execution Listeners
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      sim.mode = btn.dataset.mode;
      setStatus(`DMA Transfer Mode switched to ${sim.mode}.`);
    });
  });

  presetSelect.addEventListener('change', (e) => {
    loadPreset(e.target.value);
  });

  document.getElementById('btn-assemble').addEventListener('click', () => {
    assembleCurrentCode();
  });

  document.getElementById('btn-step').addEventListener('click', () => {
    if (sim.program.length === 0) {
      if (!assembleCurrentCode()) return;
    }
    const res = sim.step();
    renderAll();
    if (res.done) {
      stopAutoRun();
      setStatus('Execution complete.');
    }
  });

  document.getElementById('btn-run').addEventListener('click', () => {
    if (runTimer) {
      stopAutoRun();
      return;
    }
    if (sim.program.length === 0 || sim.isFinished()) {
      if (!assembleCurrentCode()) return;
    }
    document.getElementById('btn-run').textContent = 'Pause';
    runTimer = setInterval(() => {
      const res = sim.step();
      renderAll();
      if (res.done) {
        stopAutoRun();
        setStatus('Execution complete.');
      }
    }, 320);
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    assembleCurrentCode();
  });

  document.getElementById('btn-clear-mem').addEventListener('click', () => {
    sim.clearMemory();
    renderMemoryGrids();
    setStatus('RAM and I/O Peripheral FIFO cleared.');
  });

  loadPreset('io_to_ram');
});
