const HOJA_ID = '1c47EdPM2qUpcgZz6jsszHBYO_kCfVdbWZJ-58ysHJGo';
const PESTANA = 'Pedidos Dulzor';
const COLUMNAS = {
  id: 'Código de solicitud', creado: 'Fecha de registro', estado: 'Estado',
  design: 'Diseño', date: 'Fecha del evento', flavor: 'Sabor', people: 'Personas',
  name: 'Nombre del cliente', contact: 'Teléfono o correo', foto: 'Foto de referencia'
};
const ESTADOS = ['Pendiente', 'Cotizada', 'Reservada', 'Pagada', 'Cancelada'];
const SECRETO = 'SHARED_SECRET';

function prepararDulzor() {
  return conBloqueo(function() {
    const tabla = abrirTabla();
    const hoja = tabla.hoja;
    hoja.setFrozenRows(1);
    hoja.getRange(1, 1, 1, tabla.encabezados.length)
      .setFontWeight('bold').setBackground('#53271e').setFontColor('#fff8ef');
    const regla = SpreadsheetApp.newDataValidation().requireValueInList(ESTADOS, true)
      .setAllowInvalid(false).build();
    hoja.getRange(2, tabla.indices.estado + 1, hoja.getMaxRows() - 1).setDataValidation(regla);
    hoja.autoResizeColumns(1, tabla.encabezados.length);
    hoja.setColumnWidth(tabla.indices.design + 1, 260);
    console.log('Pedidos Dulzor preparada en ' + hoja.getParent().getUrl());
    return PESTANA;
  });
}

function abrirTabla() {
  const libro = SpreadsheetApp.openById(HOJA_ID);
  const hoja = libro.getSheetByName(PESTANA) || libro.insertSheet(PESTANA);
  const ancho = hoja.getLastColumn();
  const encabezados = ancho ? hoja.getRange(1, 1, 1, ancho).getDisplayValues()[0] : [];
  const indices = {};
  let cambio = false;
  Object.keys(COLUMNAS).forEach(function(k) {
    let i = encabezados.indexOf(COLUMNAS[k]);
    if (i < 0) {
      i = encabezados.indexOf(k);
      if (i < 0) i = encabezados.length;
      encabezados[i] = COLUMNAS[k];
      cambio = true;
    }
    indices[k] = i;
  });
  if (cambio) {
    const faltan = encabezados.length - hoja.getMaxColumns();
    if (faltan > 0) hoja.insertColumnsAfter(hoja.getMaxColumns(), faltan);
    hoja.getRange(1, 1, 1, encabezados.length).setValues([encabezados]);
  }
  return {hoja, indices, encabezados};
}

function conBloqueo(accion) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return accion(); }
  finally { try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); } }
}

function doPost(e) {
  const input = JSON.parse(e.postData.contents);
  if (!SECRETO || SECRETO === 'SHARED_' + 'SECRET' || input.secret !== SECRETO)
    return json({error:'Acceso denegado'});
  return json(conBloqueo(function() {
    const {hoja, indices, encabezados} = abrirTabla();
    const ultima = hoja.getLastRow();
    if (input.action === 'list') {
      const filas = ultima > 1 ? hoja.getRange(2, 1, ultima - 1, encabezados.length).getDisplayValues() : [];
      return {orders: filas.filter(r => r[indices.id]).reverse().map(function(r) {
        const pedido = {};
        Object.keys(indices).forEach(k => pedido[k] = r[indices[k]]);
        return pedido;
      })};
    }
    if (!/^DZ-[a-zA-Z0-9-]+$/.test(String(input.id || ''))) return {error:'Código inválido'};
    const celda = ultima > 1 && hoja.getRange(2, indices.id + 1, ultima - 1)
      .createTextFinder(input.id).matchEntireCell(true).findNext();
    if (input.action === 'photo' && celda) {
      const url = hoja.getRange(celda.getRow(), indices.foto + 1).getDisplayValue();
      const match = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/.exec(url);
      if (!match) return {photo:null};
      const blob = DriveApp.getFileById(match[1]).getBlob();
      if (!/^image\/(jpeg|png|webp)$/.test(blob.getContentType())) return {photo:null};
      return {photo:'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes())};
    }
    if (input.action === 'state' && celda && ESTADOS.includes(input.estado)) {
      hoja.getRange(celda.getRow(), indices.estado + 1).setValue(input.estado);
      return {ok:true};
    }
    if (input.action !== 'create' || input.order.id !== input.id) return {error:'Operación inválida'};
    if (celda) return {ok:true};
    const pedido = input.order;
    let archivo;
    try {
      if (pedido.photo) {
        const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(pedido.photo);
        if (!m) return {error:'Formato de imagen inválido'};
        archivo = DriveApp.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), 'image/' + m[1], input.id + '.' + m[1]));
        pedido.foto = archivo.getUrl();
      }
      const fila = Array(encabezados.length).fill('');
      Object.keys(indices).forEach(k => fila[indices[k]] = pedido[k] ? "'" + String(pedido[k]) : '');
      hoja.getRange(ultima + 1, 1, 1, fila.length).setNumberFormat('@').setValues([fila]);
      SpreadsheetApp.flush();
      return {ok:true};
    } catch (err) {
      if (archivo) archivo.setTrashed(true);
      throw err;
    }
  }));
}

function json(v) {
  return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON);
}
