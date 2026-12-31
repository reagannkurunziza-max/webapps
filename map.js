"use strict";

// The coordinates are illustrative and use a shared 700 × 360 drawing space.
const routeMap = (() => {
  const canvas = document.querySelector("#route-map");
  const context = canvas.getContext("2d");
  let locations = [];
  let deliveries = [];
  let zoom = 1;

  const terrain = [
    [[0, 0], [192, 0], [162, 70], [190, 131], [91, 184], [0, 188]],
    [[340, 0], [555, 0], [524, 69], [571, 117], [449, 153], [372, 104]],
    [[528, 215], [622, 155], [700, 159], [700, 360], [585, 360], [555, 294]],
    [[0, 287], [92, 253], [143, 277], [235, 360], [0, 360]],
  ];
  const roads = [
    [[-20, 235], [64, 218], [144, 168], [234, 180], [314, 140], [384, 166], [447, 151], [520, 131], [599, 142], [730, 109]],
    [[272, -8], [277, 54], [316, 91], [314, 140], [278, 191], [297, 236], [325, 273], [300, 365]],
    [[88, 370], [146, 314], [199, 279], [214, 221], [234, 180], [230, 128], [257, 87], [277, 54]],
    [[714, 289], [653, 265], [605, 259], [528, 239], [473, 247], [417, 229], [367, 246], [325, 273], [286, 285], [199, 279]],
    [[488, 367], [487, 305], [473, 247], [483, 197], [447, 151], [445, 98], [410, 55], [420, -6]],
    [[-5, 99], [70, 112], [141, 88], [201, 101], [257, 87], [316, 91], [365, 103], [445, 98], [513, 78], [585, 95], [651, 69], [704, 77]],
    [[137, -14], [147, 42], [141, 88], [122, 132], [144, 168], [145, 224], [122, 272], [146, 314]],
    [[584, -8], [569, 48], [585, 95], [599, 142], [560, 183], [528, 239], [551, 292], [586, 369]],
  ];

  function line(points, color, width, fill = "") {
    context.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });

    if (fill) {
      context.closePath();
      context.fillStyle = fill;
      context.fill();
    }
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }

  function circle(x, y, radius, fill, stroke, width = 1) {
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fillStyle = fill;
    context.fill();
    context.lineWidth = width;
    context.strokeStyle = stroke;
    context.stroke();
  }

  function drawRoute(hub, destination) {
    const bend = Math.min(hub.y, destination.y) - 42;
    const middle = (hub.x + destination.x) / 2;
    context.beginPath();
    context.moveTo(hub.x, hub.y);
    context.quadraticCurveTo(middle, bend, destination.x, destination.y);
    context.lineWidth = 2.5;
    context.strokeStyle = "#178359";
    context.setLineDash([7, 5]);
    context.stroke();
    context.setLineDash([]);
    const x = (hub.x + 2 * middle + destination.x) / 4;
    const y = (hub.y + 2 * bend + destination.y) / 4;
    circle(x, y, 5, "#178359", "#fff", 2);
  }

  function draw() {
    if (!context || !canvas.clientWidth || !canvas.clientHeight) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const density = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    context.fillStyle = "#e9efe5";
    context.fillRect(0, 0, width, height);
    context.save();
    const scale = Math.min(width / 700, height / 360) * zoom;
    context.translate((width - 700 * scale) / 2, (height - 360 * scale) / 2);
    context.scale(scale, scale);

    terrain.forEach((area, index) => line(area, "#d6e4d3", 1, index % 2 ? "#deebd9" : "#d9e7d6"));
    for (let ridge = 0; ridge < 21; ridge++) {
      const points = Array.from({ length: 36 }, (_, index) => {
        const x = index * 22 - 35;
        const y = ridge * 19 - 15 + Math.sin(index * .36 + ridge * .42) * 15 + Math.cos(index * .22) * 11;
        return [x, y];
      });
      line(points, "#d0dfcf", .65);
    }
    line([[-30, 120], [34, 105], [64, 128], [113, 116], [133, 145], [174, 141], [196, 129], [228, 141], [253, 168]], "#a8d2d3", 4);
    line([[471, 350], [502, 325], [540, 329], [558, 307], [605, 312], [629, 284], [669, 281], [726, 253]], "#a8d2d3", 5);
    roads.forEach((road) => line(road, "#d2ddd1", 6));
    roads.forEach((road) => line(road, "#f9faf4", 4));
    context.font = "700 12px system-ui";
    context.fillStyle = "#596f61";
    context.fillText("KAMONYI", 102, 227);
    context.fillText("GASABO", 512, 79);
    context.fillText("KICUKIRO", 461, 298);

    const activeDestinations = new Set(deliveries.filter((delivery) => delivery.status === "In flight").map((delivery) => delivery.destination));
    const hub = locations.find((location) => location.kind === "Distribution hub");
    if (hub) locations.filter((location) => activeDestinations.has(location.id)).forEach((location) => drawRoute(hub, location));

    locations.forEach((location) => {
      const isHub = location === hub;
      circle(location.x, location.y, isHub ? 9 : 6, isHub ? "#135a42" : "#fff", isHub ? "#fff" : "#448670", 2);
      context.font = "700 12px system-ui";
      const label = location.mapLabel || location.name;
      const labelWidth = context.measureText(label).width + 12;
      context.fillStyle = "#fffffff2";
      context.fillRect(location.x - labelWidth / 2, location.y + 11, labelWidth, 20);
      context.fillStyle = "#234638";
      context.textAlign = "center";
      context.fillText(label, location.x, location.y + 25);
      context.textAlign = "start";
    });
    context.restore();
  }

  const zoomIn = document.querySelector("#zoom-in");
  const zoomOut = document.querySelector("#zoom-out");
  function setZoom(value) {
    zoom = value;
    zoomIn.disabled = zoom >= 2;
    zoomOut.disabled = zoom <= .75;
    draw();
  }

  zoomIn.addEventListener("click", () => setZoom(Math.min(2, zoom + .25)));
  zoomOut.addEventListener("click", () => setZoom(Math.max(.75, zoom - .25)));
  new ResizeObserver(draw).observe(canvas);

  return {
    update(nextLocations, nextDeliveries) {
      locations = nextLocations;
      deliveries = nextDeliveries;
      draw();
    },
  };
})();
